const express = require('express');
const router = express.Router();
const db = require('./db');
const { authenticateToken, requireAdmin } = require('./auth');

// ==========================================
// 1. Get all classes
// ==========================================
router.get('/', async (req, res) => {
    try {
        const query = `
            SELECT 
                c.c_id AS id, 
                c.c_name AS name, 
                c.c_description AS description, 
                c.c_schedule AS schedule, 
                c.c_capacity AS capacity, 
                c.c_isActive AS isActive, 
                c.tr_id AS tr_id,
                c.c_createdAt AS createdAt,
                (SELECT COUNT(*) FROM booking b WHERE b.c_id = c.c_id) as _count_bookings,
                t.tr_id AS t_id, 
                t.tr_name AS t_name, 
                t.tr_specialty AS t_specialty, 
                t.tr_bio AS t_bio, 
                t.tr_imageUrl AS t_imageUrl, 
                t.tr_createdAt AS t_createdAt
            FROM class c
            LEFT JOIN trainer t ON c.tr_id = t.tr_id
            ORDER BY c.c_schedule ASC
        `;

        const [rows] = await db.query(query);
        const classes = rows.map((row) => {
            const {
                _count_bookings, t_id, t_name, t_specialty, t_bio, t_imageUrl, t_createdAt,
                ...rest
            } = row;

            return {
                ...rest,
                isActive: !!rest.isActive,
                trainer: t_id ? {
                    id: t_id,
                    name: t_name,
                    specialty: t_specialty,
                    bio: t_bio,
                    imageUrl: t_imageUrl,
                    createdAt: t_createdAt
                } : null,
                _count: { bookings: parseInt(_count_bookings) }
            };
        });

        res.json(classes);
    } catch (err) {
        res.status(500).json({ error: 'Server Error' });
    }
});

// ==========================================
// 2. Admin create class
// ==========================================
router.post('/', authenticateToken, requireAdmin, async (req, res) => {
    try {
        const { name, capacity, schedule, description, trainerId } = req.body;
        const capacityNumber = Number(capacity);
        const scheduleDate = new Date(schedule);

        if (!name || !capacity || !schedule) return res.status(400).json({ error: 'Missing required fields' });
        if (capacityNumber <= 0) return res.status(400).json({ error: 'Capacity must be greater than 0' });
        if (scheduleDate <= new Date()) return res.status(400).json({ error: 'Schedule must be in the future' });

        const [result] = await db.query(
            `INSERT INTO class (c_name, c_capacity, c_schedule, c_description, c_isActive, tr_id) VALUES (?, ?, ?, ?, ?, ?)`,
            [String(name), capacityNumber, scheduleDate, description || null, true, trainerId ? Number(trainerId) : null]
        );

        const [rows] = await db.query(`
            SELECT c_id AS id, c_name AS name, c_description AS description, c_schedule AS schedule, 
            c_capacity AS capacity, c_isActive AS isActive, tr_id AS trainerId, c_createdAt AS createdAt 
            FROM class WHERE c_id = ?
        `, [result.insertId]);
        
        const newClass = rows[0];
        if (newClass) newClass.isActive = !!newClass.isActive;
        res.json(newClass);
    } catch (err) {
        res.status(500).json({ error: 'Server Error' });
    }
});

// ==========================================
// 3. Admin toggle class status
// ==========================================
router.put('/:id/toggle', authenticateToken, requireAdmin, async (req, res) => {
    try {
        const classId = parseInt(req.params.id);
        const [classRows] = await db.query('SELECT c_isActive AS isActive FROM class WHERE c_id = ?', [classId]);
        if (classRows.length === 0) return res.status(404).json({ error: 'Class not found' });

        await db.query('UPDATE class SET c_isActive = ? WHERE c_id = ?', [!classRows[0].isActive, classId]);
        
        const [updatedRows] = await db.query(`
            SELECT c_id AS id, c_name AS name, c_description AS description, c_schedule AS schedule, 
            c_capacity AS capacity, c_isActive AS isActive, tr_id AS trainerId, c_createdAt AS createdAt 
            FROM class WHERE c_id = ?
        `, [classId]);

        const updatedClass = updatedRows[0];
        if (updatedClass) updatedClass.isActive = !!updatedClass.isActive;
        res.json(updatedClass);
    } catch (err) {
        res.status(500).json({ error: 'Server Error' });
    }
});

// ==========================================
// 4. Admin update class
// ==========================================
router.put('/:id', authenticateToken, requireAdmin, async (req, res) => {
    try {
        const classId = parseInt(req.params.id);
        const { name, capacity, schedule, description, trainerId } = req.body;
        const capacityNumber = Number(capacity);
        const scheduleDate = new Date(schedule);

        if (!name || !capacity || !schedule) return res.status(400).json({ error: 'Missing required fields' });
        if (capacityNumber <= 0) return res.status(400).json({ error: 'Capacity must be greater than 0' });

        const [result] = await db.query(
            `UPDATE class SET c_name = ?, c_capacity = ?, c_schedule = ?, c_description = ?, tr_id = ? WHERE c_id = ?`,
            [name, capacityNumber, scheduleDate, description || null, trainerId ? Number(trainerId) : null, classId]
        );

        if (result.affectedRows === 0) return res.status(404).json({ error: 'Class not found' });
        res.json({ message: 'Class updated' });
    } catch (err) {
        res.status(500).json({ error: 'Server Error' });
    }
});

// ==========================================
// 5. Admin delete class
// ==========================================
router.delete('/:id', authenticateToken, requireAdmin, async (req, res) => {
    try {
        const classId = parseInt(req.params.id);
        await db.query('DELETE FROM class WHERE c_id = ?', [classId]);
        res.json({ message: 'Class deleted' });
    } catch (err) {
        res.status(500).json({ error: 'Server Error' });
    }
});

module.exports = router;