const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');
const { db, initDatabase } = require('./database');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const PORT = process.env.PORT || 3004;

app.use(express.json());

// Enable CORS
app.use((req, res, next) => {
    res.header("Access-Control-Allow-Origin", "*");
    res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept");
    res.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    if (req.method === 'OPTIONS') {
        return res.sendStatus(200);
    }
    next();
});

// Helper to write mock emails to SQLite
function sendMockEmail(toEmail, subject, body) {
    const id = `email-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
    const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    
    db.run("INSERT INTO mock_emails (id, toEmail, subject, body, timestamp) VALUES (?, ?, ?, ?, ?)", [
        id, toEmail, subject, body, timestamp
    ], (err) => {
        if (err) console.error("Error inserting mock email:", err);
    });
}

// Smart Matchmaking logic on SQLite items list
function runSmartMatchmaking(newItem) {
    db.all("SELECT * FROM items", (err, rows) => {
        if (err) return console.error("Error fetching items for matchmaking:", err);
        
        const items = rows.map(r => ({ ...r, tags: JSON.parse(r.tags) }));
        const lostItems = items.filter(i => i.status === 'Lost');
        const foundItems = items.filter(i => i.status === 'Found');
        
        lostItems.forEach(lost => {
            foundItems.forEach(found => {
                // Check if the match involves the newly reported item
                if (lost.id !== newItem.id && found.id !== newItem.id) return;
                
                let score = 0;

                // Category match (35 points)
                if (lost.category === found.category) {
                    score += 35;
                } else {
                    return;
                }

                // Title keyword match (up to 30 points)
                const lostTokens = lost.name.toLowerCase().split(/\s+/).filter(t => t.length > 2);
                const foundTokens = found.name.toLowerCase().split(/\s+/).filter(t => t.length > 2);
                let titleMatches = 0;
                lostTokens.forEach(t => {
                    if (foundTokens.includes(t)) titleMatches++;
                });
                if (lostTokens.length > 0) {
                    score += Math.min(30, (titleMatches / lostTokens.length) * 30);
                }

                // Tags match (up to 20 points)
                const lostTags = lost.tags.map(t => t.toLowerCase());
                const foundTags = found.tags.map(t => t.toLowerCase());
                let tagMatches = 0;
                lostTags.forEach(t => {
                    if (foundTags.includes(t)) tagMatches++;
                });
                if (lostTags.length > 0) {
                    score += Math.min(20, (tagMatches / lostTags.length) * 20);
                }

                // Location match (up to 15 points)
                const lostLoc = lost.location.toLowerCase();
                const foundLoc = found.location.toLowerCase();
                const locationWords = ['library', 'gym', 'park', 'cafeteria', 'mall', 'subway', 'station', 'building', 'room'];
                locationWords.forEach(word => {
                    if (lostLoc.includes(word) && foundLoc.includes(word)) {
                        score += 15;
                    }
                });

                const finalScore = Math.min(100, Math.round(score));
                if (finalScore >= 45) {
                    const partnerName = lost.id === newItem.id ? found.name : lost.name;
                    const matchNotiId = `noti-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
                    const matchNoti = {
                        id: matchNotiId,
                        text: `<strong>Smart Engine:</strong> Match found! A matching <strong>${partnerName}</strong> was identified (${finalScore}% confidence).`,
                        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                        read: 0,
                        itemId: found.id
                    };

                    // Insert match notification into SQLite
                    db.run("INSERT INTO notifications (id, text, timestamp, read, itemId) VALUES (?, ?, ?, ?, ?)", [
                        matchNoti.id, matchNoti.text, matchNoti.timestamp, matchNoti.read, matchNoti.itemId
                    ], (err) => {
                        if (err) return console.error("Error inserting match notification:", err);
                        
                        // Send mock emails to both reporters
                        let lostEmail = lost.contactInfo;
                        let lostName = lost.contactName;
                        let foundEmail = found.contactInfo;
                        let foundName = found.contactName;

                        db.all("SELECT * FROM users WHERE username = ? OR username = ?", [lost.reporterUser, found.reporterUser], (err, users) => {
                            if (!err && users) {
                                const lostUser = users.find(u => u.username === lost.reporterUser);
                                if (lostUser) {
                                    lostEmail = lostUser.email;
                                    lostName = lostUser.fullName;
                                }
                                const foundUser = users.find(u => u.username === found.reporterUser);
                                if (foundUser) {
                                    foundEmail = foundUser.email;
                                    foundName = foundUser.fullName;
                                }
                            }
                            
                            // Email to Lost reporter
                            const subjectLost = `Reunite Smart Match: Potential match found for your lost ${lost.name}`;
                            const bodyLost = `Hi ${lostName},\n\nOur matchmaking engine identified a potential match for your reported lost item: "${lost.name}" with a found item: "${found.name}" (Match Confidence: ${finalScore}%).\n\nLocation: ${found.location}\nContact Name: ${found.contactName}\nContact Info: ${found.contactInfo}\n\nPlease check the dashboard for details!\n\nBest regards,\nReunite Team`;
                            sendMockEmail(lostEmail, subjectLost, bodyLost);

                            // Email to Found reporter
                            const subjectFound = `Reunite Smart Match: Potential match found for your found ${found.name}`;
                            const bodyFound = `Hi ${foundName},\n\nOur matchmaking engine identified a potential match for your reported found item: "${found.name}" with a lost item: "${lost.name}" (Match Confidence: ${finalScore}%).\n\nLocation: ${lost.location}\nContact Name: ${lost.contactName}\nContact Info: ${lost.contactInfo}\n\nPlease check the dashboard for details!\n\nBest regards,\nReunite Team`;
                            sendMockEmail(foundEmail, subjectFound, bodyFound);

                            // Finally broadcast updated state (which includes new emails/notifications)
                            broadcastState();
                        });
                    });
                }
            });
        });
    });
}

// Serve static assets
app.use(express.static(path.join(__dirname)));

// REST APIs
app.get('/api/items', (req, res) => {
    db.all("SELECT * FROM items", (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        const items = rows.map(r => ({ ...r, tags: JSON.parse(r.tags) }));
        res.json(items);
    });
});

app.post('/api/items', (req, res) => {
    const item = req.body;
    item.id = `item-${Date.now()}`;
    item.createdAt = new Date().toISOString();
    
    db.run(`
        INSERT INTO items (
            id, name, category, status, date, description, location, contactName, contactInfo, tags, imageUrl, createdAt, reporterUser
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
        item.id, item.name, item.category, item.status, item.date, item.description, item.location, item.contactName, item.contactInfo,
        JSON.stringify(item.tags || []), item.imageUrl, item.createdAt, item.reporterUser || 'guest'
    ], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        
        // Execute Smart matchmaking checks
        runSmartMatchmaking(item);
        
        // Broadcast state updates
        broadcastState();

        res.status(201).json(item);
    });
});

// Submit a claim (updates item to pending verification and inserts claim record)
app.post('/api/items/:id/claim', (req, res) => {
    const itemId = req.params.id;
    const { claimerUsername, verificationDetails } = req.body;
    const claimer = claimerUsername || 'guest';
    
    db.get("SELECT * FROM items WHERE id = ?", [itemId], (err, item) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!item) return res.status(404).json({ error: "Item not found" });

        const originalStatus = item.status;
        
        // Update item status
        db.run("UPDATE items SET status = 'Claimed - Verification Pending' WHERE id = ?", [itemId], function(err) {
            if (err) return res.status(500).json({ error: err.message });
            
            // Insert claim record
            const claimId = `claim-${Date.now()}`;
            db.run(`
                INSERT INTO claims (
                    id, itemId, claimerUsername, verificationDetails, status, originalStatus, createdAt
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
            `, [
                claimId, itemId, claimer, verificationDetails || '', 'Pending', originalStatus, new Date().toISOString()
            ], function(err) {
                if (err) return res.status(500).json({ error: err.message });
                
                // Add claim notification
                const notiId = `noti-${Date.now()}`;
                const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                const text = `Reunion Claim: User <strong>${claimer}</strong> submitted a claim for <strong>${item.name}</strong>.`;
                
                db.run("INSERT INTO notifications (id, text, timestamp, read, itemId) VALUES (?, ?, ?, ?, ?)", [
                    notiId, text, timestamp, 0, itemId
                ], (err) => {
                    if (err) console.error("Error creating reunion notification:", err);
                    broadcastState();
                    res.json({ success: true });
                });
            });
        });
    });
});

app.get('/api/claims', (req, res) => {
    db.all("SELECT * FROM claims", (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows || []);
    });
});

// Approve a claim
app.post('/api/claims/:id/approve', (req, res) => {
    const claimId = req.params.id;
    
    db.get("SELECT * FROM claims WHERE id = ?", [claimId], (err, claim) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!claim) return res.status(404).json({ error: "Claim not found" });

        db.run("UPDATE claims SET status = 'Approved' WHERE id = ?", [claimId], function(err) {
            if (err) return res.status(500).json({ error: err.message });

            db.run("UPDATE items SET status = 'Claimed' WHERE id = ?", [claim.itemId], function(err) {
                if (err) return res.status(500).json({ error: err.message });

                db.get("SELECT name FROM items WHERE id = ?", [claim.itemId], (err, item) => {
                    const itemName = item ? item.name : 'Item';
                    const notiId = `noti-${Date.now()}`;
                    const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                    const text = `Reunion Success: <strong>${itemName}</strong> has been claimed!`;

                    db.run("INSERT INTO notifications (id, text, timestamp, read, itemId) VALUES (?, ?, ?, ?, ?)", [
                        notiId, text, timestamp, 0, claim.itemId
                    ], (err) => {
                        if (err) console.error("Error creating success notification:", err);
                        broadcastState();
                        res.json({ success: true });
                    });
                });
            });
        });
    });
});

// Decline a claim
app.post('/api/claims/:id/decline', (req, res) => {
    const claimId = req.params.id;

    db.get("SELECT * FROM claims WHERE id = ?", [claimId], (err, claim) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!claim) return res.status(404).json({ error: "Claim not found" });

        db.run("UPDATE claims SET status = 'Rejected' WHERE id = ?", [claimId], function(err) {
            if (err) return res.status(500).json({ error: err.message });

            const originalStatus = claim.originalStatus || 'Lost';

            db.run("UPDATE items SET status = ? WHERE id = ?", [originalStatus, claim.itemId], function(err) {
                if (err) return res.status(500).json({ error: err.message });

                db.get("SELECT name FROM items WHERE id = ?", [claim.itemId], (err, item) => {
                    const itemName = item ? item.name : 'Item';
                    const notiId = `noti-${Date.now()}`;
                    const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                    const text = `Claim Declined: Verification proof for <strong>${itemName}</strong> did not pass. Item status is restored to <strong>${originalStatus}</strong>.`;

                    db.run("INSERT INTO notifications (id, text, timestamp, read, itemId) VALUES (?, ?, ?, ?, ?)", [
                        notiId, text, timestamp, 0, claim.itemId
                    ], (err) => {
                        if (err) console.error("Error creating decline notification:", err);
                        broadcastState();
                        res.json({ success: true });
                    });
                });
            });
        });
    });
});

app.get('/api/notifications', (req, res) => {
    db.all("SELECT * FROM notifications ORDER BY id DESC", (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        const notifications = rows.map(r => ({ ...r, read: r.read === 1 }));
        res.json(notifications);
    });
});

app.post('/api/notifications/read-all', (req, res) => {
    db.run("UPDATE notifications SET read = 1", function(err) {
        if (err) return res.status(500).json({ error: err.message });
        broadcastState();
        res.json({ success: true });
    });
});

app.get('/api/emails', (req, res) => {
    db.all("SELECT * FROM mock_emails ORDER BY id DESC", (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows || []);
    });
});

app.post('/api/login', (req, res) => {
    const { username, fullName, email } = req.body;
    if (!username) {
        return res.status(400).json({ error: 'Username is required' });
    }

    const key = username.toLowerCase().trim();
    
    db.get("SELECT * FROM users WHERE username = ?", [key], (err, user) => {
        if (err) return res.status(500).json({ error: err.message });
        
        if (user) {
            res.json(user);
        } else {
            // Auto register
            const newUser = {
                username: key,
                fullName: fullName || username,
                email: email || `${key}@domain.com`
            };
            db.run("INSERT INTO users (username, fullName, email) VALUES (?, ?, ?)", [
                newUser.username, newUser.fullName, newUser.email
            ], (err) => {
                if (err) return res.status(500).json({ error: err.message });
                res.json(newUser);
            });
        }
    });
});

// Broadcast state updates helper
function broadcastState() {
    db.all("SELECT * FROM items", (err, itemRows) => {
        if (err) return console.error(err);
        const items = itemRows.map(r => ({ ...r, tags: JSON.parse(r.tags) }));
        
        db.all("SELECT * FROM notifications ORDER BY id DESC", (err, notiRows) => {
            if (err) return console.error(err);
            const notifications = notiRows.map(r => ({ ...r, read: r.read === 1 }));
            
            db.all("SELECT * FROM claims", (err, claimRows) => {
                if (err) return console.error(err);
                const claims = claimRows || [];
                
                db.all("SELECT * FROM mock_emails ORDER BY id DESC", (err, emailRows) => {
                    if (err) return console.error(err);
                    const emails = emailRows || [];
                    
                    broadcast({
                        type: 'state_updated',
                        items,
                        notifications,
                        claims,
                        emails
                    });
                });
            });
        });
    });
}

function broadcast(data) {
    const payload = JSON.stringify(data);
    wss.clients.forEach(client => {
        if (client.readyState === WebSocket.OPEN) {
            client.send(payload);
        }
    });
}

// WebSocket Connection Router
wss.on('connection', (ws) => {
    console.log('Client session connected to WebSocket network.');

    // Fetch and send initial states from SQLite
    db.all("SELECT * FROM items", (err, itemRows) => {
        if (err) return;
        const items = itemRows.map(r => ({ ...r, tags: JSON.parse(r.tags) }));
        
        db.all("SELECT * FROM notifications ORDER BY id DESC", (err, notiRows) => {
            if (err) return;
            const notifications = notiRows.map(r => ({ ...r, read: r.read === 1 }));
            
            db.all("SELECT * FROM claims", (err, claimRows) => {
                if (err) return;
                const claims = claimRows || [];
                
                db.all("SELECT * FROM mock_emails ORDER BY id DESC", (err, emailRows) => {
                    if (err) return;
                    const emails = emailRows || [];
                    
                    ws.send(JSON.stringify({
                        type: 'init_state',
                        items,
                        notifications,
                        claims,
                        emails
                    }));
                });
            });
        });
    });

    ws.on('message', (messageStr) => {
        try {
            const data = JSON.parse(messageStr);
            if (data.type === 'ping') {
                ws.send(JSON.stringify({ type: 'pong' }));
            }
        } catch (e) {
            console.error('Error handling WebSocket message:', e);
        }
    });

    ws.on('close', () => {
        console.log('Client session disconnected from WebSocket.');
    });
});

// Initialize database tables before binding port
initDatabase()
    .then(() => {
        server.listen(PORT, () => {
            console.log(`========================================================================`);
            console.log(`    REUNITE LOST & FOUND NODE SQLITE SERVER ACTIVE // PORT ${PORT}`);
            console.log(`    Access client app at: http://localhost:${PORT}/`);
            console.log(`========================================================================`);
        });
    })
    .catch((err) => {
        console.error("Database initialization failed. Server aborted.", err);
    });
