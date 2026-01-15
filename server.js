const express = require('express');
const axios = require('axios');
const cors = require('cors');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Proxy endpoint untuk menghindari CORS
app.post('/api/proxy', async (req, res) => {
    try {
        const { url, method = 'GET', headers = {}, data = null } = req.body;
        
        const response = await axios({
            url,
            method,
            headers: {
                'Content-Type': 'application/json',
                ...headers
            },
            data: method !== 'GET' ? data : undefined,
            timeout: 30000
        });
        
        res.json({
            success: true,
            data: response.data,
            status: response.status
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message,
            status: error.response?.status
        });
    }
});

// Endpoint untuk download file
app.post('/api/download', async (req, res) => {
    try {
        const { url } = req.body;
        
        const response = await axios.get(url, {
            responseType: 'arraybuffer',
            timeout: 30000
        });
        
        res.json({
            success: true,
            data: response.data.toString('utf8')
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// Simpan hasil scan (opsional)
app.post('/api/save-result', (req, res) => {
    const result = req.body;
    // Simpan ke database atau file
    console.log('Scan result saved:', result);
    res.json({ success: true });
});

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});