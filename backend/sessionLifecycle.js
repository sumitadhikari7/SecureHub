"use strict";

function sessionOperation(session, method) {
  return new Promise((resolve, reject) => {
    session[method]((error) => error ? reject(error) : resolve());
  });
}

async function establishSession(req, identity) {
  await sessionOperation(req.session, "regenerate");
  Object.assign(req.session, identity);
  await sessionOperation(req.session, "save");
}

async function endSession(req, res, cookieName) {
  const { path, sameSite, secure, httpOnly } = req.session.cookie;
  await sessionOperation(req.session, "destroy");
  res.clearCookie(cookieName, { path, sameSite, secure, httpOnly });
}

module.exports = { establishSession, endSession };
