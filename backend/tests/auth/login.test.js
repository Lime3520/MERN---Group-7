process.env.JWT_SECRET ||= 'auth-login-test-secret';

const { test, mock } = require('node:test');
const assert = require('node:assert/strict');

const User = require('../../mongoosemodels/User');
const { login } = require('../../controllers/authController');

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

test('login authenticates a verified user and returns a token', async () => {
  const user = {
    _id: '123456789012345678901234',
    username: 'Test User',
    email: 'test@example.com',
    emailVerified: true,
    createdAt: new Date(),
    checkPassword: async (password) => password === 'password123'
  };

  const findOne = mock.method(User, 'findOne', (filter) => {
    assert.deepEqual(filter, {
      email: 'test@example.com'
    });

    return {
      select: async (fields) => {
        assert.equal(fields, '+password');
        return user;
      }
    };
  });

  try {
    const response = createResponse();

    await login({
      body: {
        email: ' TEST@example.com ',
        password: 'password123'
      }
    }, response, (error) => {
      throw error;
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.message, 'Login successful');

    assert.ok(response.body.token);
    assert.equal(response.body.user.id, user._id);
    assert.equal(response.body.user.username, user.username);
    assert.equal(response.body.user.email, user.email);

    assert.equal(Object.hasOwn(response.body.user, 'password'), false);
    assert.equal(findOne.mock.callCount(), 1);
  } finally {
    findOne.mock.restore();
  }
});

test('login rejects missing required fields', async () => {
  const response = createResponse();

  await login({
    body: {
      email: 'test@example.com'
    }
  }, response, (error) => {
    throw error;
  });

  assert.equal(response.statusCode, 400);
});

test('login rejects invalid email addresses', async () => {
  const response = createResponse();

  await login({
    body: {
      email: 'invalid-email',
      password: 'password123'
    }
  }, response, (error) => {
    throw error;
  });

  assert.equal(response.statusCode, 400);
  assert.match(response.body.error, /email/i);
});

test('login rejects an account that does not exist or has an incorrect password', async () => {
  const findOne = mock.method(User, 'findOne', () => ({
    select: async () => null
  }));

  try {
    const response = createResponse();

    await login({
      body: {
        email: 'unknown@example.com',
        password: 'password123'
      }
    }, response, (error) => {
      throw error;
    });

    assert.equal(response.statusCode, 401);
    assert.match(response.body.error, /invalid email or password/i);
  } finally {
    findOne.mock.restore();
  }
});

test('login rejects an incorrect password', async () => {
  const user = {
    emailVerified: true,
    checkPassword: async () => false
  };

  const findOne = mock.method(User, 'findOne', () => ({
    select: async () => user
  }));

  try {
    const response = createResponse();

    await login({
      body: {
        email: 'test@example.com',
        password: 'wrongpassword'
      }
    }, response, (error) => {
      throw error;
    });

    assert.equal(response.statusCode, 401);
  } finally {
    findOne.mock.restore();
  }
});

test('login rejects users who have not verified their email', async () => {
  const user = {
    emailVerified: false,
    checkPassword: async () => true
  };

  const findOne = mock.method(User, 'findOne', () => ({
    select: async () => user
  }));

  try {
    const response = createResponse();

    await login({
      body: {
        email: 'unverified@example.com',
        password: 'password123'
      }
    }, response, (error) => {
      throw error;
    });

    assert.equal(response.statusCode, 403);
    assert.match(response.body.error, /verify your email/i);
  } finally {
    findOne.mock.restore();
  }
});