const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.join(__dirname, 'reunite.db');
const db = new sqlite3.Database(dbPath);

function initDatabase() {
    return new Promise((resolve, reject) => {
        db.serialize(() => {
            // 1. Create users table
            db.run(`
                CREATE TABLE IF NOT EXISTS users (
                    username TEXT PRIMARY KEY,
                    fullName TEXT NOT NULL,
                    email TEXT NOT NULL
                )
            `);

            // 2. Create items table
            db.run(`
                CREATE TABLE IF NOT EXISTS items (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    category TEXT NOT NULL,
                    status TEXT NOT NULL,
                    date TEXT NOT NULL,
                    description TEXT NOT NULL,
                    location TEXT NOT NULL,
                    contactName TEXT NOT NULL,
                    contactInfo TEXT NOT NULL,
                    tags TEXT NOT NULL, -- JSON string array
                    imageUrl TEXT,
                    createdAt TEXT NOT NULL,
                    reporterUser TEXT NOT NULL
                )
            `);

            // 3. Create notifications table
            db.run(`
                CREATE TABLE IF NOT EXISTS notifications (
                    id TEXT PRIMARY KEY,
                    text TEXT NOT NULL,
                    timestamp TEXT NOT NULL,
                    read INTEGER DEFAULT 0, -- 0 = false, 1 = true
                    itemId TEXT
                )
            `);

            // 4. Create claims table
            db.run(`
                CREATE TABLE IF NOT EXISTS claims (
                    id TEXT PRIMARY KEY,
                    itemId TEXT NOT NULL,
                    claimerUsername TEXT NOT NULL,
                    verificationDetails TEXT NOT NULL,
                    status TEXT NOT NULL,
                    originalStatus TEXT NOT NULL,
                    createdAt TEXT NOT NULL
                )
            `);

            // 5. Create mock_emails table
            db.run(`
                CREATE TABLE IF NOT EXISTS mock_emails (
                    id TEXT PRIMARY KEY,
                    toEmail TEXT NOT NULL,
                    subject TEXT NOT NULL,
                    body TEXT NOT NULL,
                    timestamp TEXT NOT NULL
                )
            `);


            // Check if seeding is needed
            db.get("SELECT COUNT(*) AS count FROM items", (err, row) => {
                if (err) return reject(err);
                if (row.count === 0) {
                    seedData()
                        .then(resolve)
                        .catch(reject);
                } else {
                    resolve();
                }
            });
        });
    });
}

function seedData() {
    return new Promise((resolve, reject) => {
        db.serialize(() => {
            console.log("Seeding initial database...");
            
            // Seed Users
            const insertUser = db.prepare("INSERT INTO users (username, fullName, email) VALUES (?, ?, ?)");
            const defaultUsers = [
                { username: 'tamil', fullName: 'Tamil Selvan', email: 'tamil.selvan@studentmail.edu' },
                { username: 'sarah', fullName: 'Sarah Connor', email: 's.connor@cyberdyne.org' },
                { username: 'jessica', fullName: 'Jessica Miller', email: 'jess.miller@domain.com' },
                { username: 'david', fullName: 'David K.', email: 'david.k@gmail.com' }
            ];
            
            defaultUsers.forEach(u => insertUser.run(u.username, u.fullName, u.email));
            insertUser.finalize();

            // Seed Items
            const insertItem = db.prepare(`
                INSERT INTO items (
                    id, name, category, status, date, description, location, contactName, contactInfo, tags, imageUrl, createdAt, reporterUser
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `);

            const defaultItems = [
                {
                    id: 'item-1',
                    name: 'iPhone 15 Pro Max',
                    category: 'electronics',
                    status: 'Lost',
                    date: '2026-06-18',
                    description: 'Black titanium color, 256GB version. Has a small crack in the top-left screen protector and is enclosed in a dark blue silicon case. Lockscreen wallpaper is a starry night galaxy.',
                    location: 'University Library 2nd Floor',
                    contactName: 'Tamil Selvan',
                    contactInfo: 'tamil.selvan@studentmail.edu',
                    tags: JSON.stringify(['iphone', 'apple', 'phone', 'blue case', 'cracked screen']),
                    imageUrl: 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=300&auto=format&fit=crop&q=60',
                    createdAt: new Date(Date.now() - 3600000 * 24 * 2).toISOString(),
                    reporterUser: 'tamil'
                },
                {
                    id: 'item-2',
                    name: 'iPhone 15',
                    category: 'electronics',
                    status: 'Found',
                    date: '2026-06-19',
                    description: 'Found a dark titanium-colored Apple iPhone. It has a blue silicon protective shell on the back. Lockscreen shows notification logs for messages. Picked it up near study desks.',
                    location: 'Library Cafe Area',
                    contactName: 'Sarah Connor',
                    contactInfo: 's.connor@cyberdyne.org',
                    tags: JSON.stringify(['iphone', 'phone', 'blue case', 'library']),
                    imageUrl: 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=300&auto=format&fit=crop&q=60',
                    createdAt: new Date(Date.now() - 3600000 * 5).toISOString(),
                    reporterUser: 'sarah'
                },
                {
                    id: 'item-3',
                    name: 'Golden Retriever Puppy',
                    category: 'pets',
                    status: 'Lost',
                    date: '2026-06-17',
                    description: '4-month old female Golden Retriever puppy. Answers to "Sunny". Wearing a red nylon collar with a small golden tag. Very friendly, loves people.',
                    location: 'Metro Park Dog Play Zone',
                    contactName: 'Jessica Miller',
                    contactInfo: 'jess.miller@domain.com',
                    tags: JSON.stringify(['dog', 'retriever', 'sunny', 'puppy', 'red collar']),
                    imageUrl: 'https://images.unsplash.com/photo-1543466835-00a7907e9de1?w=300&auto=format&fit=crop&q=60',
                    createdAt: new Date(Date.now() - 3600000 * 24 * 3).toISOString(),
                    reporterUser: 'jessica'
                },
                {
                    id: 'item-4',
                    name: 'Brown Leather Bi-fold Wallet',
                    category: 'wallets',
                    status: 'Claimed',
                    date: '2026-06-14',
                    description: 'Fossil brand brown leather wallet. Contained a student ID card for Tamil Selvan, transit card, and some receipt sheets. No cash.',
                    location: 'Science Building Cafeteria',
                    contactName: 'Tamil Selvan',
                    contactInfo: 'tamil.s@studentmail.edu',
                    tags: JSON.stringify(['wallet', 'leather', 'brown', 'fossil', 'id card']),
                    imageUrl: 'https://images.unsplash.com/photo-1627124718515-e219b67f8f2e?w=300&auto=format&fit=crop&q=60',
                    createdAt: new Date(Date.now() - 3600000 * 24 * 6).toISOString(),
                    reporterUser: 'tamil'
                },
                {
                    id: 'item-5',
                    name: 'House Keys with Red Keyring',
                    category: 'keys',
                    status: 'Found',
                    date: '2026-06-20',
                    description: 'Bunch of 3 keys (one copper key, two silver keys) on a red ring. Attached to a small black Lego brick key fob.',
                    location: 'Main Gym Entrance bench',
                    contactName: 'David K.',
                    contactInfo: 'david.k@gmail.com',
                    tags: JSON.stringify(['keys', 'red ring', 'lego', 'gym']),
                    imageUrl: 'https://images.unsplash.com/photo-1582139329536-e7284fece509?w=300&auto=format&fit=crop&q=60',
                    createdAt: new Date(Date.now() - 3600000 * 1).toISOString(),
                    reporterUser: 'david'
                }
            ];

            defaultItems.forEach(item => {
                insertItem.run(
                    item.id,
                    item.name,
                    item.category,
                    item.status,
                    item.date,
                    item.description,
                    item.location,
                    item.contactName,
                    item.contactInfo,
                    item.tags,
                    item.imageUrl,
                    item.createdAt,
                    item.reporterUser
                );
            });
            insertItem.finalize();

            // Seed Notification
            db.run(`
                INSERT INTO notifications (id, text, timestamp, read)
                VALUES (
                    'noti-1',
                    '<strong>Match Suggestion:</strong> Prepopulated iPhone 15 matches reported Lost iPhone 15 Pro Max.',
                    '${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}',
                    0
                )
            `, (err) => {
                if (err) return reject(err);
                console.log("Database seeded successfully.");
                resolve();
            });
        });
    });
}

module.exports = {
    db,
    initDatabase
};
