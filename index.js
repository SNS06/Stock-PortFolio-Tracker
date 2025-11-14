// ---------------------- Imports ----------------------
const express = require("express");
const mysql = require("mysql2");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const bodyParser = require("body-parser");
const cors = require("cors");
const axios = require("axios");

// ---------------------- App Setup ----------------------
const app = express();
const PORT = 5000;

const SECRET = "71fbc7fd1de400996382ccf5c8038da93d31896d158e86cc6a75a47fec5da333a9405d68bbc80aefe5cf624a4dd5a5697dc810e45d23b3362afb2048dd065a23";
const FINNHUB_API_KEY = "d302t41r01qnmrscnpa0d302t41r01qnmrscnpag";

app.use(cors());
app.use(bodyParser.json());

// ---------------------- MySQL Connection ----------------------
const db = mysql.createConnection({
  host: "localhost",
  user: "portfolio_user",
  password: "@Sns/(06)",
  database: "stock_portfolio",
});

db.connect((err) => {
  if (err) throw err;
  console.log("MySQL Connected...");
});

// ---------------------- JWT Middleware ----------------------
function authenticateToken(req, res, next) {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];
  if (!token) return res.status(401).json({ message: "No token provided" });

  jwt.verify(token, SECRET, (err, user) => {
    if (err) return res.status(403).json({ message: "Invalid token" });
    req.user = user;
    next();
  });
}

// ---------------------- Routes ----------------------

// Register User
app.post("/register", async (req, res) => {
  try {
    const { name, email, password } = req.body;
    if (!name || !email || !password) return res.status(400).json({ message: "All fields are required" });
    const hashedPassword = await bcrypt.hash(password, 10);

    db.query(
      "INSERT INTO users (name, email, password) VALUES (?, ?, ?)",
      [name, email, hashedPassword],
      (err) => {
        if (err) return res.status(400).json({ message: "User exists or DB error" });
        res.json({ message: "User registered successfully" });
      }
    );
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
});

// Login User
app.post("/login", (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ message: "Email & password required" });

  db.query("SELECT * FROM users WHERE email = ?", [email], async (err, result) => {
    if (err) return res.status(500).json({ message: "DB Error" });
    if (result.length === 0) return res.status(400).json({ message: "User not found" });

    const user = result[0];
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(401).json({ message: "Invalid credentials" });

    const token = jwt.sign({ id: user.id, name: user.name, email: user.email }, SECRET, { expiresIn: "2h" });
    res.json({ token });
  });
});

// Add Stock Transaction
app.post("/portfolio", authenticateToken, (req, res) => {
  const { company_symbol, company_name, transaction_type, quantity, price } = req.body;
  if (!company_symbol || !company_name || !transaction_type || !quantity || !price) {
    return res.status(400).json({ message: "All fields are required" });
  }

  db.query(
    `INSERT INTO portfolio (user_id, company_symbol, company_name, transaction_type, quantity, price, date)
     VALUES (?, ?, ?, ?, ?, ?, NOW())`,
    [req.user.id, company_symbol, company_name, transaction_type.toUpperCase(), quantity, price],
    (err) => {
      if (err) return res.status(500).json({ message: "Error adding stock" });
      res.json({ message: "Stock added successfully" });
    }
  );
});

// Get All Transactions
app.get("/portfolio", authenticateToken, (req, res) => {
  db.query(
    `SELECT * FROM portfolio WHERE user_id = ? ORDER BY date ASC`,
    [req.user.id],
    async (err, result) => {
      if (err) return res.status(500).json({ message: "DB error" });

      const updatedPortfolio = await Promise.all(
        result.map(async (stock) => {
          let current_price = stock.price;
          try {
            const response = await axios.get(`https://finnhub.io/api/v1/quote?symbol=${stock.company_symbol}&token=${FINNHUB_API_KEY}`);
            if (response.data && response.data.c) current_price = response.data.c;
          } catch (e) {
            console.error(`Finnhub error for ${stock.company_symbol}:`, e.message);
          }

          const profitLoss = stock.transaction_type === "BUY"
            ? (current_price - stock.price) * stock.quantity
            : (stock.price - current_price) * stock.quantity;

          return {
            id: stock.id,
            company_name: stock.company_name,
            company_symbol: stock.company_symbol,
            transaction_type: stock.transaction_type,
            quantity: stock.quantity,
            price: stock.price,
            current_price,
            date: stock.date,
            profitLoss
          };
        })
      );

      res.json(updatedPortfolio);
    }
  );
});

// Delete Stock Transaction
app.delete("/portfolio/:id", authenticateToken, (req, res) => {
  const { id } = req.params;
  db.query(
    "DELETE FROM portfolio WHERE id = ? AND user_id = ?",
    [id, req.user.id],
    (err) => {
      if (err) return res.status(500).json({ message: "Error deleting stock" });
      res.json({ message: "Stock deleted successfully" });
    }
  );
});

// ---------------------- Start Server ----------------------
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));

