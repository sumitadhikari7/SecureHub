# SecureHub: Secure Online Auction System with Fraud Detection

SecureHub is a secure online auction platform designed to provide a reliable and transparent bidding environment. The system allows users to participate in online auctions, place bids in real time, and manage their auction activities.

The platform integrates a **Machine Learning-based Fraud Detection System** that analyzes bidder behavior and identifies potentially suspicious bidding patterns, helping administrators monitor and review fraudulent activities.

## Key Features

### User Management
- User registration and authentication.
- Secure login and session management.
- User account and balance management.
- Role-based access for administrators and regular users.

### Online Auction Management
- Create and manage auctions.
- Browse available auctions.
- Classify seller listings by category and condition, with search and auction status filters.
- View auction details and current prices.
- Place bids on active auctions.
- Track bidding activities.
- Real-time auction updates.

### Machine Learning-Based Fraud Detection
- Logistic Regression-based fraud scoring.
- Analyzes nine behavioral features to identify suspicious bidding activities.
- Detects potentially suspicious patterns, including:
  - Bidder Tendency
  - Bidding Ratio
  - Successive Outbidding
  - Last Bidding
  - Auction Bids
  - Starting Price Average
  - Early Bidding
  - Winning Ratio (historical losses among auctions with substantial participation)
  - Auction Duration
- Sliding-window analysis of recent outbidding events.
- Rapid bidding detection (15-second response window).
- Unusual price escalation detection:
  - 2× price increase: 0.30 penalty.
  - 3× or greater price increase: 0.70 penalty.
- Generates a risk score for each bidder after a successful bid.
- Automatically creates a review alert when the risk score reaches the configured threshold (0.65).

### Admin Dashboard
- Monitor users and auctions.
- View machine-learning-generated fraud alerts.
- Review suspicious bidding activities.
- Monitor risk scores and fraud predictions.
- Track alert review status.
- Manage administrative activities.

### Real-Time Notifications
- Real-time auction updates using Socket.IO.
- Instant communication of relevant auction events.
- Fraud alert notifications for administrators.

### Additional Security Features
- OTP-based verification using Redis.
- Email notifications using Nodemailer.
- PostgreSQL database integration.
- Server-side validation and authentication.

---

## Technology Stack

| Technology | Purpose |
|---|---|
| React.js | Frontend development |
| Vite | Frontend build tool |
| Node.js | Backend runtime |
| Express.js | Backend framework |
| PostgreSQL | Relational database |
| Redis | OTP storage and management |
| Socket.IO | Real-time communication |
| Nodemailer | Email notifications |
| JavaScript | Backend and ML inference |

---

## Machine Learning – Fraud Detection

SecureHub uses a logistic regression model to score bidding behavior. The backend loads the weights, scaler, and threshold from [shill_model.json](machine-learning/shill_model.json).

### Model Workflow

1. A user places a bid.
2. The backend uses the accepted bid as the cutoff for its auction and bidder history.
3. Nine behavioral features are calculated.
4. Feature values are standardized using the trained model's scaling parameters.
5. The Logistic Regression model calculates a risk score using the sigmoid activation function.
6. The risk score is compared against the configured threshold.
7. If the score is greater than or equal to 0.65, a fraud alert is generated.
8. The alert is stored in PostgreSQL for administrative review.

### Fraud Detection Formula

The model uses Logistic Regression:

**Sigmoid Function:**

\[
P(y=1)=\frac{1}{1+e^{-z}}
\]

Where:

\[
z=b+\sum_{i=1}^{n}w_i x_i
\]

Here:
- \(b\) = Model intercept
- \(w_i\) = Trained model coefficients
- \(x_i\) = Standardized feature values

### Fraud Alert Classification

| Risk Score | System Action |
|---|---|
| Below 0.65 | No fraud alert generated |
| 0.65 or above | Fraud alert generated for admin review |

Administrators review each alert before taking action. The training notebook holds out entire auctions from the [UCI Shill Bidding Dataset](https://archive.ics.uci.edu/dataset/562/shill+bidding+dataset) and exports a separate candidate artifact. Benchmark performance reflects the dataset's auction-level features. Measuring live accuracy requires labeled SecureHub bids.

---

## Database

SecureHub uses PostgreSQL to store application data.

Major database entities include:

- `users` – Stores user account information.
- `auctions` – Stores auction details and pricing information.
- `bids` – Stores bidding activities.
- `fraud_alerts` – Stores machine-learning-generated fraud alerts and administrative review information.

### Fraud Alerts Table

| Column | Description |
|---|---|
| `alert_id` | Unique alert identifier |
| `user_id` | ID of the flagged bidder |
| `auction_id` | Associated auction |
| `risk_score` | ML-generated risk score |
| `prediction` | Fraud prediction |
| `alert_status` | Current review status |
| `reviewed_by` | Administrator who reviewed the alert |
| `reviewed_at` | Date and time of review |
| `created_at` | Alert creation timestamp |

---

## Project Structure

```text
SecureHub/
│
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── assets/
│   │   └── ...
│   ├── public/
│   ├── package.json
│   └── ...
│
├── backend/
│   ├── server.js
│   ├── fraudDetection.js
│   ├── package.json
│   └── ...
│
└── README.md
```

## Installation and Setup

### Prerequisites

Make sure you have installed:

- Node.js
- npm
- PostgreSQL
- Redis

### 1. Clone the Repository

```bash
git clone YOUR_REPOSITORY_URL
cd SecureHub
```

### 2. Backend Setup

```bash
cd backend
npm ci
```

Configure your backend environment variables in a `.env` file.

Example configuration:

```env
PORT=5000

DB_HOST=localhost
DB_PORT=5432
DB_NAME=securehub
DB_USER=your_database_user
DB_PASSWORD=your_database_password
REDIS_URL=redis://localhost:6379
SESSION_SECRET=your_random_session_secret
FRONTEND_URL=http://localhost:5173
GMAIL_USER=your_gmail_address
GMAIL_APP_PASS=your_gmail_app_password
```

Set a persistent session secret to keep local sessions valid across restarts. Production requires a session secret and HTTPS. `ADMIN_SESSION_SECRET` can be set separately. Existing plaintext account passwords are upgraded on valid login. Provision admin accounts through a trusted database administrator.

Start the backend:

```bash
node server.js
```

### 3. Frontend Setup

Open another terminal:

```bash
cd frontend
npm ci
npm run dev
```

### 4. Database Configuration

- Create a PostgreSQL database.
- For a fresh database, load the [PostgreSQL schema snapshot](database/schema_latest.sql) with PostgreSQL 18 tools. It includes the session, collateral, and fraud review tables used by the application.
- Apply [auction_catalog.sql](database/auction_catalog.sql) after loading the snapshot or to an existing SecureHub database. The migration adds category and condition fields and bid lookup indexes. It can be rerun, and existing listings can have empty category and condition fields.
- Configure the database connection.
- Ensure PostgreSQL and Redis are running before starting the application.

## Blockchain Bid Receipts

SecureHub can anchor accepted bids to an EVM chain through the [BidLedger contract](backend/bid-ledger/BidLedger.sol). PostgreSQL saves the bid, held collateral, and pending commitment together. A background worker submits the commitment and waits for the configured number of confirmations. The contract records a salted hash. Bidder identity, auction details, price, and the salt stay off-chain.

### Enable the bid ledger

1. Apply [bid_ledger.sql](database/bid_ledger.sql) to the SecureHub database. The migration can be rerun.
2. Choose an EVM RPC endpoint and a dedicated, funded recorder account on that network. Start with a local chain or testnet. Set the following server-only variables in `backend/.env` before deploying the contract:

   ```env
   BID_LEDGER_RPC_URL=http://127.0.0.1:8545
   BID_LEDGER_CHAIN_ID=31337
   BID_LEDGER_PRIVATE_KEY=your_recorder_private_key
   ```

3. From `backend`, run `npm run ledger:deploy`. The command validates the chain ID and prints the deployed contract address. It uses the signing account as the recorder unless `BID_LEDGER_RECORDER_ADDRESS` is supplied. Keep the private key in the backend environment or secret manager.
4. Set `BID_LEDGER_CONTRACT` to the returned address, set `BID_LEDGER_ENABLED=true`, and start the backend. `BID_LEDGER_CONFIRMATIONS` defaults to `2`. Restart the backend after changing these settings.

Recent bids show receipt progress in Auction Details. Bidders can download their own confirmed proof and check it independently by running `npm run ledger:verify -- /path/to/securehub-bid-123.json` from `backend`. Set `BID_LEDGER_RPC_URL`, `BID_LEDGER_CHAIN_ID`, and `BID_LEDGER_CONTRACT` to the expected deployment. The downloaded proof contains the bid fields and salt.

Bids accepted before the ledger was enabled have no receipt. If the RPC endpoint is unavailable, accepted bids continue through PostgreSQL and the worker retries the queued records. The worker keeps one signed transaction in flight for the recorder account, so a stuck transaction holds subsequent anchors until it can be confirmed. Use a dedicated recorder account and preserve the configured chain and contract while the queue drains. The existing collateral and bidding flow continues to use PostgreSQL.

---

## 🔄 System Workflow

```text
          USER
            |
            v
      User Authentication
            |
            v
       Browse Auctions
            |
            v
         Place Bid
            |
            v
      Save Bid in Database
            |
            v
     Extract Bidder Features
            |
            v
      Logistic Regression
            |
            v
       Calculate Risk Score
            |
            v
      Compare with 0.65
            |
       +----+----+
       |         |
     Below     >= 0.65
      0.65       |
       |         v
       |    Generate Alert
       |         |
       |         v
       |    Store in Database
       |         |
       |         v
       |    Admin Dashboard
       |         |
       |         v
       |    Admin Review
       |
       v
  Continue Normal Bidding
```

---

## Future Enhancements

- Improve fraud detection accuracy through additional training data.
- Evaluate live scoring on labeled SecureHub bidding activity.
- Introduce more advanced behavioral analysis.
- Improve fraud alert explanations and reporting.
- Introduce enhanced security and access-control mechanisms.
- Add detailed analytics and visualization to the admin dashboard.

---

## Project Objective

The primary objective of SecureHub is to develop a secure and user-friendly online auction platform while integrating machine learning techniques to identify potentially fraudulent bidding behavior.

By combining real-time auction functionality, secure authentication, and automated fraud-risk analysis, SecureHub aims to improve transparency, monitoring, and trust in online auction activities.

---

## 👨‍💻 Project Information

**Project Name:** SecureHub

**Project Type:** Academic Project

**Project Title:** Secure Online Auction System with Fraud Detection

**Technologies:** React.js, Vite, Node.js, Express.js, PostgreSQL, Redis, Socket.IO, and Machine Learning.
