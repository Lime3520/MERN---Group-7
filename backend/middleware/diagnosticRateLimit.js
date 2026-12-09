const diagnosticWindowMs = 15 * 60 * 1000;
const diagnosticRequestLimit = 5;
let diagnosticWindowStartedAt = Date.now();
let diagnosticRequestCount = 0;

module.exports = (req, res, next) => {
  const now = Date.now();
  if (now - diagnosticWindowStartedAt >= diagnosticWindowMs) {
    diagnosticWindowStartedAt = now;
    diagnosticRequestCount = 0;
  }
  if (diagnosticRequestCount >= diagnosticRequestLimit) {
    return res.status(429).json({ error: 'The image test is temporarily rate limited. Try again later.' });
  }
  diagnosticRequestCount++;
  return next();
};
