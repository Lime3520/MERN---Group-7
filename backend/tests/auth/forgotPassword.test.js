process.env.JWT_SECRET ||= 'auth-test-only-secret';
process.env.FRONTEND_URL ||= 'http://localhost:3000';

const { test, mock } = require('node:test');
const assert = require('node:assert/strict');

const User = require('../../mongoosemodels/User');
const emailService = require('../../config/email');
const { forgotPassword } = require('../../controllers/authController');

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

test('forgot password generates a reset token and sends an email', async () => {
  const user = {
    email: 'test@example.com',
    emailVerified: true,
    save: mock.fn(async () => {})
  };

  const findOne = mock.method(User, 'findOne', async (filter) => {
    assert.deepEqual(filter, {
      email: 'test@example.com'
    });

    return user;
  });

  const sendEmail = mock.method(emailService, 'sendEmail', async (email) => {
    assert.equal(email.to, user.email);
    assert.equal(email.subject, 'Reset your password');
    assert.match(email.text, /reset-password\?token=/);
  });

  try {
    const response = createResponse();

    await forgotPassword({
      body: {
        email: ' TEST@example.com '
      }
    }, response, (error) => {
      throw error;
    });

    assert.equal(response.statusCode, 200);
    assert.match(response.body.message, /password reset email/i);

    assert.ok(user.passwordResetToken);
    assert.ok(user.passwordResetExpires instanceof Date);

    assert.equal(user.save.mock.callCount(), 1);
    assert.equal(sendEmail.mock.callCount(), 1);
    assert.equal(findOne.mock.callCount(), 1);
  } finally {
    findOne.mock.restore();
    sendEmail.mock.restore();
  }
});

test('forgot password returns a generic response when the account does not exist', async () => {
  const findOne = mock.method(User, 'findOne', async () => null);

  const sendEmail = mock.method(emailService, 'sendEmail', async () => {
    throw new Error('Email should not be sent');
  });

  try {
    const response = createResponse();

    await forgotPassword({
      body: {
        email: 'unknown@example.com'
      }
    }, response, (error) => {
      throw error;
    });

    assert.equal(response.statusCode, 200);
    assert.match(response.body.message, /if an eligible account exists/i);
    assert.equal(sendEmail.mock.callCount(), 0);
  } finally {
    findOne.mock.restore();
    sendEmail.mock.restore();
  }
});

test('forgot password returns a generic response for an unverified account', async () => {
  const user = {
    email: 'test@example.com',
    emailVerified: false
  };

  const findOne = mock.method(User, 'findOne', async () => user);

  const sendEmail = mock.method(emailService, 'sendEmail', async () => {
    throw new Error('Email should not be sent');
  });

  try {
    const response = createResponse();

    await forgotPassword({
      body: {
        email: 'test@example.com'
      }
    }, response, (error) => {
      throw error;
    });

    assert.equal(response.statusCode, 200);
    assert.equal(sendEmail.mock.callCount(), 0);
  } finally {
    findOne.mock.restore();
    sendEmail.mock.restore();
  }
});

test('forgot password rejects an invalid email address', async () => {
  const response = createResponse();

  await forgotPassword({
    body: {
      email: 'invalid-email'
    }
  }, response, (error) => {
    throw error;
  });

  assert.equal(response.statusCode, 400);
  assert.match(response.body.error, /email/i);
});

test('forgot password rejects a missing email', async () => {
  const response = createResponse();

  await forgotPassword({
    body: {}
  }, response, (error) => {
    throw error;
  });

  assert.equal(response.statusCode, 400);
});