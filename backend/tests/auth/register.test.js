process.env.JWT_SECRET ||= 'auth-register-test-secret';
process.env.FRONTEND_URL ||= 'http://localhost:3000';

const { test, mock } = require('node:test');
const assert = require('node:assert/strict');

const User = require('../../mongoosemodels/User');
const emailService = require('../../config/email');
const { register } = require('../../controllers/authController');

function createResponse() {
  return {
    statusCode: null,
    body: null,

    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },

    json(body) {
      this.body = body;
      return this;
    }
  };
}

test('registration creates an account and sends a verification email', async () => {
  const user = {
    _id: '123456789012345678901234',
    username: 'Test User',
    email: 'test@example.com',
    createdAt: new Date()
  };

  const findOne = mock.method(User, 'findOne', async () => null);

  const create = mock.method(User, 'create', async (document) => {
    assert.equal(document.username, 'Test User');
    assert.equal(document.email, 'test@example.com');
    assert.equal(document.password, 'password123');
    assert.equal(document.emailVerified, false);
    assert.ok(document.emailVerificationToken);
    assert.ok(document.emailVerificationExpires instanceof Date);

    return user;
  });

  const sendEmail = mock.method(emailService, 'sendEmail', async (email) => {
    assert.equal(email.to, user.email);
    assert.equal(email.subject, 'Verify your email address');
    assert.match(email.text, /verify-email\?token=/);
  });

  try {
    const response = createResponse();

    await register({
      body: {
        username: '  Test User  ',
        email: 'test@example.com',
        password: 'password123'
      }
    }, response, (error) => {
      throw error;
    });

    assert.equal(response.statusCode, 201);
    assert.equal(response.body.user.id, user._id);
    assert.equal(response.body.user.username, user.username);
    assert.equal(response.body.user.email, user.email);

    assert.equal(findOne.mock.callCount(), 1);
    assert.equal(create.mock.callCount(), 1);
    assert.equal(sendEmail.mock.callCount(), 1);

    assert.equal(Object.hasOwn(response.body.user, 'password'), false);
  } finally {
    findOne.mock.restore();
    create.mock.restore();
    sendEmail.mock.restore();
  }
});

test('registration rejects missing required fields', async () => {
  const response = createResponse();

  await register({
    body: {
      username: 'Test User',
      email: 'test@example.com'
    }
  }, response, (error) => {
    throw error;
  });

  assert.equal(response.statusCode, 400);
});

test('registration rejects usernames that are too short', async () => {
  const response = createResponse();

  await register({
    body: {
      username: 'A',
      email: 'test@example.com',
      password: 'password123'
    }
  }, response, (error) => {
    throw error;
  });

  assert.equal(response.statusCode, 400);
  assert.match(response.body.error, /Username/);
});

test('registration rejects passwords shorter than eight characters', async () => {
  const response = createResponse();

  await register({
    body: {
      username: 'Test User',
      email: 'test@example.com',
      password: 'short'
    }
  }, response, (error) => {
    throw error;
  });

  assert.equal(response.statusCode, 400);
  assert.match(response.body.error, /password/i);
});

test('registration rejects invalid email addresses', async () => {
  const response = createResponse();

  await register({
    body: {
      username: 'Test User',
      email: 'not-an-email',
      password: 'password123'
    }
  }, response, (error) => {
    throw error;
  });

  assert.equal(response.statusCode, 400);
  assert.match(response.body.error, /email/i);
});

test('registration rejects an email that already exists', async () => {
  const findOne = mock.method(User, 'findOne', async () => ({
    email: 'existing@example.com'
  }));

  try {
    const response = createResponse();

    await register({
      body: {
        username: 'Test User',
        email: 'existing@example.com',
        password: 'password123'
      }
    }, response, (error) => {
      throw error;
    });

    assert.equal(response.statusCode, 409);
    assert.match(response.body.error, /already exists/i);
    assert.equal(findOne.mock.callCount(), 1);
  } finally {
    findOne.mock.restore();
  }
});