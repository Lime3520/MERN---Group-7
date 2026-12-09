process.env.JWT_SECRET ||= 'auth-test-only-secret';
const { test, mock } = require('node:test');
const assert = require('node:assert/strict');

const User = require('../../mongoosemodels/User');
const { resetPassword } = require('../../controllers/authController');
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

test('password reset updates the password and clears the reset token', async () => {
  const user = {
    password: 'old-password',
    passwordResetToken: hashToken('valid-reset-token'),
    passwordResetExpires: new Date(Date.now() + 60000),
    save: mock.fn(async () => {})
  };

  const findOne = mock.method(User, 'findOne', () => ({
    select: async (fields) => {
      assert.equal(
        fields,
        '+passwordResetToken +passwordResetExpires'
      );

      return user;
    }
  }));

  try {
    const response = createResponse();

    await resetPassword({
      body: {
        token: 'valid-reset-token',
        password: 'newpassword123'
      }
    }, response, (error) => {
      throw error;
    });

    assert.equal(response.statusCode, 200);
    assert.equal(user.password, 'newpassword123');
    assert.equal(user.passwordResetToken, undefined);
    assert.equal(user.passwordResetExpires, undefined);
    assert.equal(user.save.mock.callCount(), 1);
    assert.equal(findOne.mock.callCount(), 1);
  } finally {
    findOne.mock.restore();
  }
});

test('password reset rejects missing required fields', async () => {
  const response = createResponse();

  await resetPassword({
    body: {
      token: 'valid-reset-token'
    }
  }, response, (error) => {
    throw error;
  });

  assert.equal(response.statusCode, 400);
  assert.match(response.body.error, /required/i);
});

test('password reset rejects passwords shorter than eight characters', async () => {
  const response = createResponse();

  await resetPassword({
    body: {
      token: 'valid-reset-token',
      password: 'short'
    }
  }, response, (error) => {
    throw error;
  });

  assert.equal(response.statusCode, 400);
  assert.match(response.body.error, /password/i);
});

test('password reset rejects invalid or expired tokens', async () => {
  const findOne = mock.method(User, 'findOne', () => ({
    select: async () => null
  }));

  try {
    const response = createResponse();

    await resetPassword({
      body: {
        token: 'invalid-token',
        password: 'newpassword123'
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