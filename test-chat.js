const request = require('supertest');
const mongoose = require('mongoose');
const { io: Client } = require('./client/node_modules/socket.io-client');
const { app, server } = require('./src/server');
const Message = require('./src/models/Message');
const User = require('./src/models/User');

const connectSocket = (url, token = null) => {
  return new Promise((resolve, reject) => {
    const options = {
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
    };
    if (token !== null) {
      options.auth = { token };
    }
    const client = Client(url, options);
    const timer = setTimeout(() => {
      client.disconnect();
      reject(new Error('Socket connection timed out'));
    }, 5000);

    client.on('connect', () => {
      clearTimeout(timer);
      resolve(client);
    });

    client.on('connect_error', (err) => {
      clearTimeout(timer);
      client.disconnect();
      reject(err);
    });
  });
};

const runChatTests = async () => {
  console.log('======================================================');
  console.log('🧪 TalentHub Recruiters Task 2 Socket & Chat Test Suite');
  console.log('======================================================');

  let candidateSocket = null;
  let agentSocket = null;
  const createdUserIds = [];
  const testRoomId = `test-room-${Date.now()}`;

  try {
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 5000;
    const baseUrl = `http://127.0.0.1:${port}`;

    // Wait for MongoDB connection if still connecting
    if (mongoose.connection.readyState !== 1) {
      await new Promise((resolve) => mongoose.connection.once('connected', resolve));
    }

    // 1. Register Candidate & Agent
    const ts = Date.now();
    const candidateRes = await request(app).post('/api/auth/register').send({
      name: 'Test Candidate',
      email: `cand.${ts}@talenthub.com`,
      password: 'Password123!',
      role: 'candidate',
      title: 'MERN Developer',
    });
    if (candidateRes.statusCode !== 201) throw new Error('Candidate register failed');
    createdUserIds.push(candidateRes.body.user._id);

    const agentRes = await request(app).post('/api/auth/register').send({
      name: 'Test Agent',
      email: `agent.${ts}@talenthub.com`,
      password: 'Password123!',
      role: 'agent',
      title: 'Technical Recruiter',
    });
    if (agentRes.statusCode !== 201) throw new Error('Agent register failed');
    createdUserIds.push(agentRes.body.user._id);

    const candidateToken = candidateRes.body.token;
    const agentToken = agentRes.body.token;
    console.log('✅ [PASS] Registered Candidate and Agent for real-time test');

    // 2. Reject Socket.io connection WITHOUT JWT
    console.log('\n[TEST 1] Socket.io connection without JWT');
    let rejectedNoToken = false;
    try {
      await connectSocket(baseUrl, null);
    } catch (err) {
      rejectedNoToken = err.message.includes('Authentication error');
      console.log(`   Rejected with: "${err.message}"`);
    }
    if (!rejectedNoToken) {
      throw new Error('Socket.io allowed connection without JWT!');
    }
    console.log('✅ [PASS] Socket.io rejected connection without JWT');

    // 3. Reject Socket.io connection WITH INVALID JWT
    console.log('\n[TEST 2] Socket.io connection with invalid JWT');
    let rejectedBadToken = false;
    try {
      await connectSocket(baseUrl, 'invalid.jwt.token');
    } catch (err) {
      rejectedBadToken = err.message.includes('Authentication error');
      console.log(`   Rejected with: "${err.message}"`);
    }
    if (!rejectedBadToken) {
      throw new Error('Socket.io allowed connection with invalid JWT!');
    }
    console.log('✅ [PASS] Socket.io rejected connection with invalid JWT');

    // 4. Connect both users with valid JWTs
    console.log('\n[TEST 3] Connecting Candidate & Agent with valid JWTs');
    candidateSocket = await connectSocket(baseUrl, candidateToken);
    agentSocket = await connectSocket(baseUrl, agentToken);
    console.log('✅ [PASS] Both users connected via Socket.io');

    // Join the same room
    await new Promise((resolve) => {
      candidateSocket.once('joined_room', resolve);
      candidateSocket.emit('join_room', testRoomId);
    });
    await new Promise((resolve) => {
      agentSocket.once('joined_room', resolve);
      agentSocket.emit('join_room', testRoomId);
    });
    console.log(`✅ [PASS] Both users joined room: ${testRoomId}`);

    // 5. Real-time message exchange
    console.log('\n[TEST 4] Real-time send_message & receive_message');
    const messageContent = 'Hello Agent, I have a question about the interview schedule!';
    const receivedPromise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Agent did not receive message')), 4000);
      agentSocket.once('receive_message', (msg) => {
        clearTimeout(timer);
        resolve(msg);
      });
    });

    candidateSocket.emit('send_message', {
      roomId: testRoomId,
      content: messageContent,
    });

    const receivedMsg = await receivedPromise;
    if (receivedMsg.content !== messageContent || receivedMsg.sender.name !== 'Test Candidate') {
      throw new Error('Received message payload mismatch');
    }
    console.log(`✅ [PASS] Agent received real-time message: "${receivedMsg.content}"`);

    // 6. Verify message persisted in MongoDB & fetched via GET /api/chats/:roomId
    console.log('\n[TEST 5] GET /api/chats/:roomId (MongoDB persistence)');
    const historyRes = await request(app)
      .get(`/api/chats/${testRoomId}`)
      .set('Authorization', `Bearer ${agentToken}`);

    if (
      historyRes.statusCode !== 200 ||
      historyRes.body.count !== 1 ||
      historyRes.body.messages[0].content !== messageContent
    ) {
      throw new Error(`GET /api/chats/:roomId failed: ${JSON.stringify(historyRes.body)}`);
    }
    console.log('✅ [PASS] Persisted message fetched via GET /api/chats/:roomId');

    // 7. Verify GET /api/chats rooms endpoint
    console.log('\n[TEST 6] GET /api/chats (Rooms list)');
    const roomsRes = await request(app)
      .get('/api/chats')
      .set('Authorization', `Bearer ${candidateToken}`);
    if (roomsRes.statusCode !== 200 || !Array.isArray(roomsRes.body.rooms) || roomsRes.body.rooms.length < 3) {
      throw new Error('GET /api/chats failed');
    }
    console.log(`✅ [PASS] GET /api/chats returned ${roomsRes.body.rooms.length} rooms`);

    // 8. Verify GET /api/chats/:roomId rejects unauthenticated request
    console.log('\n[TEST 7] GET /api/chats/:roomId without token');
    const unauthRes = await request(app).get(`/api/chats/${testRoomId}`);
    if (unauthRes.statusCode !== 401) {
      throw new Error('GET /api/chats/:roomId did not reject unauthenticated request');
    }
    console.log('✅ [PASS] Unauthenticated chat history request rejected with 401');

    console.log('\n======================================================');
    console.log('🎉 ALL 7 TASK 2 TESTS PASSED SUCCESSFULLY!');
    console.log('======================================================\n');
  } catch (error) {
    console.error('\n❌ Task 2 Test failure:', error.message);
    process.exitCode = 1;
  } finally {
    if (candidateSocket) candidateSocket.disconnect();
    if (agentSocket) agentSocket.disconnect();
    await Message.deleteMany({ roomId: testRoomId }).catch(() => {});
    if (createdUserIds.length > 0) {
      await User.deleteMany({ _id: { $in: createdUserIds } }).catch(() => {});
    }
    if (server) server.close();
    await mongoose.connection.close();
    process.exit(process.exitCode || 0);
  }
};

runChatTests();
