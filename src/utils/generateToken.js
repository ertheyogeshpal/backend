const jwt = require('jsonwebtoken');

/**
 * Generates a signed JWT with user ID, role, and tenantId.
 */
const generateToken = ({ userId, role, tenantId }) => {
  const secret = process.env.JWT_SECRET || 'crm_secret_key_default';
  const expiresIn = process.env.JWT_EXPIRES_IN || '30d';

  return jwt.sign(
    {
      userId,
      role,
      tenantId: tenantId ? tenantId.toString() : null
    },
    secret,
    {
      expiresIn
    }
  );
};

module.exports = generateToken;
