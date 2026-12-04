process.env.JWT_SECRET ||= 'auth-test-only-secret';
const { test, mock } = require('node:test');
const assert = require('node:assert/strict');

const User = require('../../mongoosemodels/User');
const { verifyEmail } = require('../../controllers/authController');
const { hashToken } = require('../../utils/tokenUtils');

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

test('email verification verifies the account and clears the token', async () => {
  const user = {
    emailVerified: false,
    emailVerificationToken: hashToken('valid-token'),
    emailVerificationExpires: new Date(Date.now() + 60000),
    save: mock.fn(async () => {})
  };

  const findOne = mock.method(User, 'findOne', () => ({
    select: async (fields) => {
      assert.equal(
        fields,
        '+emailVerificationToken +emailVerificationExpires'
      );

      return user;
    }
  }));

  try {
    const response = createResponse();

    await verifyEmail({
      body: {
        token: 'valid-token'
      }
    }, response, (error) => {
      throw error;
    });

    assert.equal(response.statusCode, 200);
    assert.equal(user.emailVerified, true);
    assert.equal(user.emailVerificationToken, undefined);
    assert.equal(user.emailVerificationExpires, undefined);
    assert.equal(user.save.mock.callCount(), 1);
    assert.equal(findOne.mock.callCount(), 1);
  } finally {
    findOne.mock.restore();
  }
});

test('email verification rejects a missing token', async () => {
  const response = createResponse();

  await verifyEmail({
    body: {}
  }, response, (error) => {
    throw error;
  });

  assert.equal(response.statusCode, 400);
  assert.match(response.body.error, /token/i);
});

test('email verification rejects an invalid or expired token', async () => {
  const findOne = mock.method(User, 'findOne', () => ({
    select: async () => null
  }));

  try {
    const response = createResponse();

    await verifyEmail({
      body: {
        token: 'invalid-token'
      }
    }, response, (error) => {
      throw error;
    });

    assert.equal(response.statusCode, 400);
    assert.match(response.body.error, /invalid or expired/i);
  } finally {
    findOne.mock.restore();
  }
});