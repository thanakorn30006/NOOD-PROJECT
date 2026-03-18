const express = require('express');
const router = express.Router();
const db = require('./db');
const { authenticateToken } = require('./auth');

// ==========================================
// 1. Create booking
// ==========================================
router.post('/', authenticateToken, async (req, res) => {
    const connection = await db.getConnection();
    try {
        const { classId } = req.body;
        const userId = parseInt(req.user.u_id);
        const parsedClassId = parseInt(classId);

        if (!parsedClassId || isNaN(parsedClassId)) return res.status(400).json({ error: 'รหัสคลาสไม่ถูกต้อง' });

        // 1. เช็คแพ็กเกจ
        const [packageRows] = await connection.query(
            `SELECT mp_id FROM memberpackage WHERE u_id = ? AND mp_startDate <= NOW() AND mp_endDate >= NOW() LIMIT 1`,
            [userId]
        );
        if (packageRows.length === 0) return res.status(403).json({ error: 'คุณต้องมีแพ็กเกจสมาชิกที่ยังไม่หมดอายุจึงจะจองคลาสได้' });

        await connection.beginTransaction();

        // 2. เช็คคลาส (FOR UPDATE)
        const [classRows] = await connection.query(
            `SELECT c.*, (SELECT COUNT(*) FROM booking b WHERE b.c_id = c.c_id) as _count_bookings FROM class c WHERE c.c_id = ? FOR UPDATE`,
            [parsedClassId]
        );
        const fitnessClass = classRows[0];
        if (!fitnessClass || !fitnessClass.c_isActive) {
            await connection.rollback();
            return res.status(400).json({ error: 'ไม่พบคลาสเรียนนี้ หรือคลาสถูกปิดใช้งาน' });
        }
        if (new Date(fitnessClass.c_schedule) < new Date()) {
            await connection.rollback();
            return res.status(400).json({ error: 'ไม่สามารถจองคลาสที่ผ่านมาแล้วได้' });
        }
        if (parseInt(fitnessClass._count_bookings) >= fitnessClass.c_capacity) {
            await connection.rollback();
            return res.status(400).json({ error: 'ขออภัย คลาสนี้เต็มแล้ว' });
        }

        // 3. เช็คการจองซ้ำ
        const [existingRows] = await connection.query('SELECT b_id FROM booking WHERE u_id = ? AND c_id = ?', [userId, parsedClassId]);
        if (existingRows.length > 0) {
            await connection.rollback();
            return res.status(400).json({ error: 'คุณได้จองคลาสนี้ไปเรียบร้อยแล้ว' });
        }

        await connection.query('INSERT INTO booking (u_id, c_id) VALUES (?, ?)', [userId, parsedClassId]);
        await connection.commit();
        res.json({ message: 'จองคลาสเรียนสำเร็จ!' });
    } catch (err) {
        await connection.rollback();
        res.status(500).json({ error: 'Server Error' });
    } finally {
        connection.release();
    }
});

// ==========================================
// 2. Get my bookings
// ==========================================
router.get('/', authenticateToken, async (req, res) => {
    try {
        const userId = parseInt(req.user.u_id);
        const sql = `
            SELECT 
                b.b_id AS id, b.u_id AS userId, b.c_id AS classId, b.b_createdAt AS createdAt,
                c.c_name AS c_name, c.c_schedule AS c_schedule, c.c_capacity AS c_capacity,
                t.tr_name AS trainerName
            FROM booking b 
            JOIN class c ON b.c_id = c.c_id 
            LEFT JOIN trainer t ON c.tr_id = t.tr_id
            WHERE b.u_id = ? 
            ORDER BY b.b_createdAt DESC
        `;
        const [rows] = await db.query(sql, [userId]);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: 'Server Error' });
    }
});

// ==========================================
// 3. Cancel booking
// ==========================================
router.delete('/:id', authenticateToken, async (req, res) => {
    try {
        const userId = parseInt(req.user.u_id);
        const bookingId = parseInt(req.params.id);
        if (!bookingId || isNaN(bookingId)) return res.status(400).json({ error: 'Invalid booking id' });

        const [bookingRows] = await db.query('SELECT u_id AS userId FROM booking WHERE b_id = ?', [bookingId]);
        if (bookingRows.length === 0) return res.status(404).json({ error: 'ไม่พบข้อมูลการจอง' });
        if (bookingRows[0].userId !== userId) return res.status(403).json({ error: 'คุณไม่มีสิทธิ์ยกเลิกการจองของผู้อื่น' });

        await db.query('DELETE FROM booking WHERE b_id = ?', [bookingId]);
        res.json({ message: 'ยกเลิกการจองเรียบร้อยแล้ว' });
    } catch (err) {
        res.status(500).json({ error: 'Server Error' });
    }
});

module.exports = router;