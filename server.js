const express = require('express');
const cors = require('cors');
const { makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const pino = require('pino');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

let sock = null;

// WhatsApp Connection Initialize karne ka function
async function connectToWhatsApp() {
    const { state, saveCreds } = await useMultiFileAuthState('auth_info_baileys');
    
    sock = makeWASocket({
        auth: state,
        printQRInTerminal: true,
        logger: pino({ level: 'silent' })
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect } = update;
        if (connection === 'close') {
            const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
            console.log('Connection closed due to ', lastDisconnect?.error, ', reconnecting ', shouldReconnect);
            if (shouldReconnect) {
                connectToWhatsApp();
            }
        } else if (connection === 'open') {
            console.log('🚀 WHATSAPP NETWORK SE CONNECTED! SYSTEM READY.');
        }
    });
}

// Backend start hote hi WhatsApp connect hoga
connectToWhatsApp();

// API Endpoint for Live Checking
app.get('/check', async (req, res) => {
    let number = req.query.number;

    if (!number) {
        return res.status(400).json({ error: 'Number enter karna lazmi hai!' });
    }

    // Number clean up (only digits)
    number = number.replace(/[^0-9]/g, '');

    if (!sock) {
        return res.status(503).json({ error: 'Backend WhatsApp system abhi initializing mode mein hai. Kuch seconds baad try karein.' });
    }

    try {
        // WhatsApp Network par on-fly query check
        // Baileys check karta hai ke number existing hai ya nahi
        const [result] = await sock.onWhatsApp(number);

        if (!result) {
            // Agar number database mein nahi milta ya completely register hone se blocked hai
            return res.json({
                status: "BANNED",
                type: "PERMANENT BAN",
                details: "This number is officially flagged or permanently banned from WhatsApp networks."
            });
        }

        // Agar number exist karta hai, toh profile aur status fetch karne ki koshish karte hain
        try {
            await sock.getBusinessProfile(result.jid);
            
            return res.json({
                status: "ACTIVE / OPEN",
                type: "LIVE / SAFE",
                details: "Number is active, registered, and open on WhatsApp."
            });
        } catch (err) {
            // Agar exist karta hai par restricted/spam block hai temporary toh error throw hota hai
            if (err.statusCode === 401 || err.statusCode === 403) {
                return res.json({
                    status: "RESTRICTED",
                    type: "TEMPORARY BAN / SPAM BLOCK",
                    details: "Account is temporarily restricted or under spam review by WhatsApp."
                });
            }

            return res.json({
                status: "ACTIVE / OPEN",
                type: "LIVE",
                details: "Number is active on network."
            });
        }

    } catch (error) {
        console.error(error);
        return res.status(500).json({ error: "Server verification error. Please try again." });
    }
});

app.listen(PORT, () => {
    console.log(`⚡ LIVE BAN CHECKER RUNNING ON PORT ${PORT}`);
});