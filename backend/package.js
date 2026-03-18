const express = require('express');
const router = express.Router();
const db = require('./db');
const { authenticateToken, requireAdmin } = require('./auth');

// --- Helper Functions ---
const getPackageById = async (id) => {
    const [rows] = await db.query('SELECT pkg_id AS id, pkg_name AS name, pkg_price AS price, pkg_duration AS duration, pkg_isActive AS isActive FROM package WHERE pkg_id = ?', [id]);
    return rows[0];
};

const hasActivePackage = async (userId) => {
    const [rows] = await db.query('SELECT mp_id FROM memberpackage WHERE u_id = ? AND mp_endDate >= NOW() LIMIT 1', [userId]);
    return rows.length > 0;
};

// --- Routes ---

// 1. Get active packages
router.get('/', async (req, res) => {
    try {
        const sql = `
            SELECT pkg_id AS id, pkg_name AS name, pkg_price AS price, pkg_duration AS duration, 
            pkg_description AS description, pkg_isActive AS isActive, pkg_createdAt AS createdAt 
            FROM package WHERE pkg_isActive = true ORDER BY pkg_price ASC
        `;
        const [packages] = await db.query(sql);
        res.json(packages);
    } catch (err) {
        res.status(500).json({ error: 'Server Error' });
    }
});





// 2. Admin get all packages
router.get('/all', authenticateToken, requireAdmin, async (req, res) => {
    try {
        const query = `
            SELECT 
                p.pkg_id AS id, p.pkg_name AS name, p.pkg_price AS price, p.pkg_duration AS duration, 
                p.pkg_description AS description, p.pkg_isActive AS isActive, p.pkg_createdAt AS createdAt,
                (SELECT COUNT(*) FROM memberpackage mp WHERE mp.pkg_id = p.pkg_id) as _count_members
            FROM package p
            ORDER BY p.pkg_price ASC
        `;
        const [rows] = await db.query(query);
        const packages = rows.map((row) => ({
            ...row,
            isActive: !!row.isActive,
            _count: { members: parseInt(row._count_members) }
        }));
        res.json(packages);
    } catch (err) {
        res.status(500).json({ error: 'Server Error' });
    }
});







// 3. Admin create package
router.post('/', authenticateToken, requireAdmin, async (req, res) => {
    try {
        const { name, price, duration, description } = req.body;
        
        // Validation
        if (!name || isNaN(parseFloat(price)) || isNaN(parseInt(duration))) {
            return res.status(400).json({ error: 'ข้อมูลไม่ครบถ้วน หรือรูปแบบราคา/ระยะเวลาไม่ถูกต้อง' });
        }

        const [result] = await db.query(
            `INSERT INTO package (pkg_name, pkg_price, pkg_duration, pkg_description, pkg_isActive) VALUES (?, ?, ?, ?, ?)`,
            [name, parseFloat(price), parseInt(duration), description || null, true]
        );
        
        const [rows] = await db.query('SELECT pkg_id AS id, pkg_name AS name, pkg_price AS price, pkg_duration AS duration FROM package WHERE pkg_id = ?', [result.insertId]);
        res.json(rows[0]);
    } catch (err) {
        res.status(500).json({ error: 'Server Error' });
    }
});




// 4. Subscribe to package
router.post('/subscribe', authenticateToken, async (req, res) => {
    try {
        const { packageId } = req.body;
        const userId = parseInt(req.user.u_id);

        const pkg = await getPackageById(packageId);
        if (!pkg || !pkg.isActive) return res.status(404).json({ error: 'Package not found' });

        if (await hasActivePackage(userId)) {
            return res.status(400).json({ error: 'คุณยังมีแพ็กเกจที่ยังไม่หมดอายุ' });
        }

        const stats = {
            start: new Date(),
            end: new Date()
        };
        stats.end.setDate(stats.end.getDate() + pkg.duration);

        const [result] = await db.query(
            `INSERT INTO memberpackage (u_id, pkg_id, mp_name, mp_price, mp_startDate, mp_endDate) VALUES (?, ?, ?, ?, ?, ?)`,
            [userId, pkg.id, pkg.name, pkg.price, stats.start, stats.end]
        );

        const [rows] = await db.query(`
            SELECT mp.mp_id AS id, p.pkg_name AS name, mp.mp_startDate AS startDate, mp.mp_endDate AS endDate 
            FROM memberpackage mp
            JOIN package p ON mp.pkg_id = p.pkg_id
            WHERE mp.mp_id = ?
        `, [result.insertId]);
        
        res.json(rows[0]);
    } catch (err) {
        res.status(500).json({ error: 'Subscription failed' });
    }
});





// 5. Get my active package
router.get('/my-active', authenticateToken, async (req, res) => {
    try {
        const userId = parseInt(req.user.u_id);
        const [rows] = await db.query(`
            SELECT mp.mp_id AS id, mp.u_id AS userId, mp.pkg_id AS packageId, p.pkg_name AS name, p.pkg_price AS price, 
            mp.mp_startDate AS startDate, mp.mp_endDate AS endDate 
            FROM memberpackage mp
            JOIN package p ON mp.pkg_id = p.pkg_id
            WHERE mp.u_id = ? AND mp.mp_startDate <= NOW() AND mp.mp_endDate >= NOW()
            ORDER BY mp.mp_endDate DESC LIMIT 1
        `, [userId]);
        res.json(rows[0] || null);
    } catch (err) {
        res.status(500).json({ error: 'Error fetching active package' });
    }
});





// 6. Get subscription history
router.get('/history', authenticateToken, async (req, res) => {
    try {
        const userId = parseInt(req.user.u_id);
        const [rows] = await db.query(`
            SELECT mp.mp_id AS id, p.pkg_name AS name, p.pkg_price AS price, 
            mp.mp_startDate AS startDate, mp.mp_endDate AS endDate 
            FROM memberpackage mp
            JOIN package p ON mp.pkg_id = p.pkg_id
            WHERE mp.u_id = ? 
            ORDER BY mp.mp_id DESC
        `, [userId]);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: 'Error fetching history' });
    }
});





// 7. ยกเลิกแพ็กเกจปัจจุบัน
router.delete('/cancel-active', authenticateToken, async (req, res) => {
    try {
        const userId = parseInt(req.user.u_id);
        await db.query('DELETE FROM memberpackage WHERE u_id = ? AND mp_endDate >= NOW()', [userId]);
        res.json({ message: 'ยกเลิกแพ็กเกจสำเร็จ' });
    } catch (err) {
        res.status(500).json({ error: 'ไม่สามารถยกเลิกได้' });
    }
});




// 8. Admin update package (NEW)
router.put('/:id', authenticateToken, requireAdmin, async (req, res) => {
    try {
        const packageId = parseInt(req.params.id);
        const { name, price, duration, description, isActive } = req.body;

        if (!name || isNaN(parseFloat(price)) || isNaN(parseInt(duration))) {
            return res.status(400).json({ error: 'ข้อมูลไม่ครบถ้วน หรือรูปแบบราคา/ระยะเวลาไม่ถูกต้อง' });
        }

        const [result] = await db.query(
            `UPDATE package SET pkg_name = ?, pkg_price = ?, pkg_duration = ?, pkg_description = ?, pkg_isActive = ? WHERE pkg_id = ?`,
            [name, parseFloat(price), parseInt(duration), description || null, isActive ?? true, packageId]
        );

        if (result.affectedRows === 0) return res.status(404).json({ error: 'Package not found' });
        res.json({ message: 'Package updated' });
    } catch (err) {
        res.status(500).json({ error: 'Server Error' });
    }
});

// 9. Admin delete package (NEW)
router.delete('/:id', authenticateToken, requireAdmin, async (req, res) => {
    try {
        const packageId = parseInt(req.params.id);
        await db.query('DELETE FROM package WHERE pkg_id = ?', [packageId]);
        res.json({ message: 'Package deleted' });
    } catch (err) {
        if (err.code === 'ER_ROW_IS_REFERENCED_2') {
            return res.status(400).json({ error: 'ไม่สามารถลบได้เนื่องจากมีสมาชิกใช้งานแพ็กเกจนี้อยู่ (ลองปิดการใช้งานแทน)' });
        }
        res.status(500).json({ error: 'Server Error' });
    }
});

module.exports = router;