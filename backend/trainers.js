const express = require('express');
const router = express.Router();
const db = require('./db');

// ==========================================
// 1. Get trainers
// ==========================================
router.get('/all', async (req, res) => {
    try {
        const sql = `
            SELECT tr_id AS id, tr_name AS name, tr_specialty AS specialty, 
            tr_bio AS bio, tr_imageUrl AS imageUrl, tr_createdAt AS createdAt 
            FROM trainer ORDER BY tr_createdAt DESC
        `;
        const [trainers] = await db.query(sql);
        res.json(trainers);
    } catch (err) {
        res.status(500).json({ error: 'Failed' });
    }
});

// ==========================================
// 2. Create trainer
// ==========================================
router.post('/create', async (req, res) => {
    try {
        const { name, specialty, bio } = req.body;
        if (!name || !specialty) return res.status(400).json({ error: 'Missing required fields' });

        const [result] = await db.query(
            `INSERT INTO trainer (tr_name, tr_specialty, tr_bio, tr_imageUrl) VALUES (?, ?, ?, ?)`,
            [name, specialty, bio || null, null]
        );

        const [rows] = await db.query(`
            SELECT tr_id AS id, tr_name AS name, tr_specialty AS specialty, 
            tr_bio AS bio, tr_imageUrl AS imageUrl, tr_createdAt AS createdAt 
            FROM trainer WHERE tr_id = ?
        `, [result.insertId]);
        res.status(201).json(rows[0]);
    } catch (err) {
        res.status(500).json({ error: 'Failed' });
    }
});

// ==========================================
// 3. Update trainer
// ==========================================
router.put('/:id', async (req, res) => {
    try {
        const id = parseInt(req.params.id);
        const { name, specialty, bio } = req.body;
        if (!name || !specialty) return res.status(400).json({ error: 'Missing required fields' });

        const [result] = await db.query(
            `UPDATE trainer SET tr_name = ?, tr_specialty = ?, tr_bio = ? WHERE tr_id = ?`,
            [name, specialty, bio || null, id]
        );

        if (result.affectedRows === 0) return res.status(404).json({ error: 'Trainer not found' });
        res.json({ message: 'Trainer updated' });
    } catch (err) {
        res.status(500).json({ error: 'Failed' });
    }
});

// ==========================================
// 4. Delete trainer
// ==========================================
router.delete('/:id', async (req, res) => {
    try {
        const id = parseInt(req.params.id);
        if (!id || isNaN(id)) return res.status(400).json({ error: 'Invalid trainer id' });

        await db.query('DELETE FROM trainer WHERE tr_id = ?', [id]);
        res.json({ message: 'Deleted' });
    } catch (err) {
        res.status(500).json({ error: 'Failed' });
    }
});

module.exports = router;