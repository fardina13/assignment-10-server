const { ObjectId } = require('mongodb');

let JWKS;

const authenticateUser = (userCollection) => {
  return async (req, res, next) => {
    try {
      const authHeader = req.headers.authorization;

      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).send({
          message: 'Authentication token is required',
        });
      }

      const token = authHeader.split(' ')[1];

      // jose is an ES module, so use dynamic import
      const { jwtVerify, createRemoteJWKSet } = await import('jose');

      if (!JWKS) {
  const authUrl = process.env.BETTER_AUTH_URL;

  console.log("BETTER_AUTH_URL:", authUrl);

  if (!authUrl) {
    throw new Error("BETTER_AUTH_URL is missing");
  }

  const jwksUrl = new URL("/api/auth/jwks", authUrl);

  console.log("JWKS URL:", jwksUrl.toString());

  JWKS = createRemoteJWKSet(jwksUrl);
}

      const { payload } = await jwtVerify(token, JWKS, {
        issuer: process.env.BETTER_AUTH_URL,
        audience: process.env.BETTER_AUTH_URL,
      });

      const userId = payload.sub;

      if (!userId || !ObjectId.isValid(userId)) {
        return res.status(401).send({
          message: 'Invalid user token',
        });
      }

      const user = await userCollection.findOne({
        _id: new ObjectId(userId),
      });

      if (!user) {
        return res.status(401).send({
          message: 'User not found',
        });
      }

      if (user.banned) {
        return res.status(403).send({
          message: 'Your account has been blocked',
        });
      }

      req.user = {
  id: user._id.toString(),
  name: user.name,
  email: user.email,
  image: user.image || '',
  role: user.role || 'user',
  membership: user.membership || 'free',
};

      next();

    } catch (error) {
      console.error('JWT verification error:', error.message);

      return res.status(401).send({
        message: 'Invalid or expired token',
      });
    }
  };
};

const authorizeAdmin = (req, res, next) => {
  if (req.user?.role !== 'admin') {
    return res.status(403).send({
      message: 'Admin access required',
    });
  }

  next();
};

module.exports = {
  authenticateUser,
  authorizeAdmin,
};
