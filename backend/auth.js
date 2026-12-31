const { establishSession, endSession } = require('./sessionLifecycle');
const express = require('express');
const router = express.Router();
const { Pool } = require('pg');
const redis = require('redis');
const nodemailer = require('nodemailer');
const { hashPassword, verifyPassword, validPassword } = require('./passwords');
const { issueOtp, consumeOtp } = require('./otp');

const validEmail = (email) => typeof email === 'string' && email.length <= 255 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

// Database Connection Pool
const pool = new Pool({
  user: process.env.DB_USER,
  host: process.env.DB_HOST,
  database: process.env.DB_NAME,
  password: process.env.DB_PASSWORD,
  port: process.env.DB_PORT,
});

// Redis Cache Client
const redisClient = redis.createClient({ url: process.env.REDIS_URL });
redisClient.on("error", (err) => console.error("Redis error:", err.code || err.name));

redisClient.connect().catch((err) => {
  console.error("Redis Connection Error:", err);
});

// Nodemailer Gmail Transporter
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.GMAIL_USER,
    pass: process.env.GMAIL_APP_PASS,
  },
});

// Shared helper: builds suspension payload / auto-lifts expired suspensions
async function checkAndSyncSuspension(user) {
  if (user.status !== 'suspended') {
    return { suspended: false };
  }

  if (user.suspended_until && new Date(user.suspended_until) <= new Date()) {
    await pool.query(
      `UPDATE users
       SET status = 'active', suspended_at = NULL, suspended_until = NULL, suspension_reason = NULL
       WHERE user_id = $1`,
      [user.user_id]
    );
    return { suspended: false };
  }

  return {
    suspended: true,
    reason: user.suspension_reason || "No reason provided.",
    suspendedUntil: user.suspended_until || null, // null = permanent
  };
}

// -----------------------------------------------------------------------------
// 1. REGISTER STEP 1: Send OTP to Registration Email
// -----------------------------------------------------------------------------
router.post('/register-otp', async (req, res) => {
  const { email } = req.body ?? {};

  if (!validEmail(email)) {
    return res.status(400).json({ message: 'Email address is required.' });
  }

  try {
    // Check if email already exists in Postgres
    const userCheck = await pool.query(
      'SELECT user_id FROM users WHERE email = $1',
      [email]
    );

    if (userCheck.rows.length > 0) {
      return res.status(400).json({
        message: 'Email is already registered.',
      });
    }

    const generatedOtp = await issueOtp(redisClient, `register_otp:${email}`);
    if (!generatedOtp) return res.status(429).json({ message: 'Wait before requesting another code.' });

    // Send Mail
    await transporter.sendMail({
      from: `"SecureHub" <${process.env.GMAIL_USER}>`,
      to: email,
      subject: 'SecureHub Registration Verification Code',
      html: `
        <div style="font-family:sans-serif;padding:20px;border:1px solid #eee;border-radius:5px;">
          <h2>SecureHub Account Registration</h2>
          <p>Your verification code is:</p>
          <h1 style="color:#4F46E5;letter-spacing:2px;font-size:32px;">
            ${generatedOtp}
          </h1>
          <p style="font-size:12px;color:#666;">
            This code is valid for 5 minutes.
          </p>
        </div>
      `,
    });


    res.status(200).json({
      message: 'Verification code sent to your email.',
    });
  } catch (err) {
    console.error('Register OTP Error:', err);
    res.status(500).json({
      message: 'Failed to send verification email.',
    });
  }
});

// -----------------------------------------------------------------------------
// 2. REGISTER STEP 2: Verify OTP & Create User Record
// -----------------------------------------------------------------------------
router.post('/register', async (req, res) => {
  const {
    firstName,
    middleName,
    lastName,
    phone,
    email,
    password,
    otp,
  } = req.body ?? {};

  if (!validEmail(email) || !validPassword(password) || password.trim().length < 8 ||
      typeof firstName !== 'string' || !firstName.trim() || [firstName, middleName, lastName, phone].some(
        (value) => value != null && (typeof value !== 'string' || value.length > 100)
      ) || (phone && phone.length > 20) ||
      [firstName, middleName, lastName].filter(Boolean).join(' ').length > 100) {
    return res.status(400).json({ message: 'Enter a valid name, email, and password of at least eight characters.' });
  }

  if (!otp) {
    return res.status(400).json({ message: 'Verification OTP is required.' });
  }

  try {
    if (!(await consumeOtp(redisClient, `register_otp:${email}`, otp))) {
      return res.status(400).json({
        message: 'Invalid or expired verification code.',
      });
    }

    const fullName = [firstName, middleName, lastName]
      .filter(Boolean)
      .join(' ');

    // Insert user into PostgreSQL
    await pool.query(
      `
      INSERT INTO users
      (full_name, email, phone_number, password, status)
      VALUES ($1, $2, $3, $4, 'active')
      `,
      [fullName, email, phone, await hashPassword(password)]
    );

    res.status(201).json({
      message: 'Account verified & created successfully!',
    });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(400).json({
        message: 'Email is already registered.',
      });
    }

    console.error('Registration Insertion Error:', err);

    res.status(500).json({
      message: 'Server database failure during account creation.',
    });
  }
});

// -----------------------------------------------------------------------------
// 3. LOGIN STEP 1 - Verify Password & Send OTP
// -----------------------------------------------------------------------------
router.post('/login', async (req, res) => {
  const { email, password } = req.body ?? {};
  if (!validEmail(email) || !validPassword(password)) {
    return res.status(401).json({ message: 'Invalid email or password.' });
  }
  try {
    const userCheck = await pool.query(
      'SELECT user_id, password, status, suspended_until, suspension_reason FROM users WHERE email = $1',
      [email]
    );

    if (userCheck.rows.length === 0) {
      return res.status(401).json({
        message: 'Invalid email or password.',
      });
    }

    const user = userCheck.rows[0];

    const credentials = await verifyPassword(password, user.password, { trimLegacy: true });
    if (!credentials) {
      return res.status(401).json({
        message: 'Invalid email or password.',
      });
    }

    const suspensionInfo = await checkAndSyncSuspension(user);
    if (suspensionInfo.suspended) {
      return res.status(403).json({
        message: 'Your account has been suspended.',
        suspended: true,
        reason: suspensionInfo.reason,
        suspendedUntil: suspensionInfo.suspendedUntil,
      });
    }

    if (credentials.upgrade) {
      await pool.query('UPDATE users SET password = $1 WHERE user_id = $2 AND password = $3',
        [credentials.upgrade, user.user_id, user.password]);
    }
    const generatedOtp = await issueOtp(redisClient, `otp:${email}`);
    if (!generatedOtp) return res.status(429).json({ message: 'Wait before requesting another code.' });

    await transporter.sendMail({
      from: `"SecureHub" <${process.env.GMAIL_USER}>`,
      to: email,
      subject: 'SecureHub Access Code',
      html: `
        <div style="font-family:sans-serif;padding:20px;border:1px solid #eee;border-radius:5px;">
          <h2>SecureHub Verification</h2>
          <p>Your login verification code is:</p>
          <h1 style="color:#4F46E5;letter-spacing:2px;font-size:32px;">
            ${generatedOtp}
          </h1>
          <p style="font-size:12px;color:#666;">
            This code is valid for 5 minutes.
          </p>
        </div>
      `,
    });


    res.status(200).json({
      message: 'Verification code sent to email.',
    });
  } catch (err) {
    console.error('Authentication Error:', err);

    res.status(500).json({
      message: 'Backend error during processing.',
    });
  }
});

// -----------------------------------------------------------------------------
// 4. LOGIN STEP 2 - Verify OTP
// -----------------------------------------------------------------------------
router.post('/verify-otp', async (req, res) => {
  const { email, otp } = req.body ?? {};
  if (!validEmail(email)) return res.status(400).json({ message: 'Email address is required.' });

  try {
    if (!(await consumeOtp(redisClient, `otp:${email}`, otp))) {
      return res.status(401).json({
        message: 'Invalid or expired code challenge parameters.',
      });
    }

    const userResult = await pool.query(
      `
      SELECT
        user_id,
        full_name,
        email,
        phone_number,
        status,
        suspended_until,
        suspension_reason
      FROM users
      WHERE email = $1
      `,
      [email]
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({
        message: 'User account not found.',
      });
    }

    const user = userResult.rows[0];

    const suspensionInfo = await checkAndSyncSuspension(user);
    if (suspensionInfo.suspended) {
      return res.status(403).json({
        message: 'Your account has been suspended.',
        suspended: true,
        reason: suspensionInfo.reason,
        suspendedUntil: suspensionInfo.suspendedUntil,
      });
    }

    await establishSession(req, {
      userId: user.user_id,
      userName: user.full_name,
      email: user.email,
    });

    res.status(200).json({
      message: "Access granted.",
      user: {
        user_id: user.user_id,
        full_name: user.full_name,
        email: user.email,
        phone_number: user.phone_number,
        status: user.status,
      },
    });
  } catch (err) {
    console.error('OTP Verification Error:', err);

    res.status(500).json({
      message: 'Verification pipeline process failure.',
    });
  }
});

// -----------------------------------------------------------------------------
// 5. SESSION & AUTH HELPERS
// -----------------------------------------------------------------------------
router.get("/me", (req, res) => {
  if (!req.session.userId) {
    return res.status(401).json({
      error: "Not logged in",
    });
  }

  res.json({
    user_id: req.session.userId,
    full_name: req.session.userName,
    email: req.session.email,
  });
});

router.post('/logout', async (req, res) => {
  const sessionId = req.sessionID;
  try {
    await endSession(req, res, 'connect.sid');
    req.app.get('io').in(`user-session:${sessionId}`).disconnectSockets(true);
    res.json({ message: "Logged out" });
  } catch (error) {
    console.error("User logout error:", error);
    res.status(500).json({ error: "Could not log out" });
  }
});

module.exports = router;