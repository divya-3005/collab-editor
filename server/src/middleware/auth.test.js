import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { authenticate } from './auth.js';

function mockRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    }
  };
  return res;
}

describe('authenticate middleware', () => {
  before(() => {
    process.env.JWT_SECRET = 'test-secret-that-is-at-least-32-chars-long';
  });

  it('rejects requests without Authorization header', () => {
    const req = { headers: {} };
    const res = mockRes();
    let called = false;

    authenticate(req, res, () => { called = true; });
    assert.equal(called, false);
    assert.equal(res.statusCode, 401);
  });

  it('rejects share tokens to prevent privilege confusion', () => {
    const shareToken = jwt.sign(
      { documentId: 'doc-1', permission: 'edit', type: 'share' },
      process.env.JWT_SECRET
    );
    const req = { headers: { authorization: `Bearer ${shareToken}` } };
    const res = mockRes();
    let called = false;

    authenticate(req, res, () => { called = true; });
    assert.equal(called, false);
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.error, 'Invalid token type');
  });

  it('accepts valid auth tokens and attaches req.userId', () => {
    const authToken = jwt.sign(
      { userId: 'user-123', type: 'auth' },
      process.env.JWT_SECRET
    );
    const req = { headers: { authorization: `Bearer ${authToken}` } };
    const res = mockRes();
    let called = false;

    authenticate(req, res, () => { called = true; });
    assert.equal(called, true);
    assert.equal(req.userId, 'user-123');
  });
});
