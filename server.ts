import express from 'express';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';

dotenv.config();

// Simple in-memory / file-based storage fallback to verify persistence
const DATA_DIR = path.join(process.cwd(), 'data');
const BOOKINGS_FILE = path.join(DATA_DIR, 'bookings.json');
const BLOCKED_DATES_FILE = path.join(DATA_DIR, 'blocked_dates.json');

// Ensure database directories exist
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR);
}

// Helper to read initial or default bookings
function getBookings() {
  if (fs.existsSync(BOOKINGS_FILE)) {
    try {
      return JSON.parse(fs.readFileSync(BOOKINGS_FILE, 'utf-8'));
    } catch {
      return [];
    }
  }
  
  // Return some initial seed bookings so the dashboard has high-quality data
  const seed = [
    {
      id: 'ROHI-83718',
      customerName: 'Sushmita Dwivedi',
      customerEmail: 'sushmita.dwivedi@outlook.com',
      customerPhone: '098372 16254',
      date: '2026-11-14', // Auspicious wedding date
      packageId: 'pkg-shahi',
      packageName: 'The Shahi Legacy',
      priceQuote: 185000,
      addons: [],
      venueAddress: 'Lebua Palace Hazratganj, Lucknow',
      status: 'approved',
      notes: 'Haldi outdoors. Traditional Awadhi decor with mogra & marigold lines. Special aesthetic requests for bridal profile portraits.',
      createdAt: new Date().toISOString()
    },
    {
      id: 'ROHI-94627',
      customerName: 'Varun Malhotra',
      customerEmail: 'varun.malhotra89@gmail.com',
      customerPhone: '091823 47612',
      date: '2026-12-08',
      packageId: 'pkg-nawabi',
      packageName: 'Nawabi Legacy (Pre-Wedding)',
      priceQuote: 93000,
      addons: ['add-drone'],
      venueAddress: 'Dilkusha Ruins Sunset gardens, Lucknow',
      status: 'pending',
      notes: 'Need pre-wedding footage with drone aerial views near Dilkusha gardens.',
      createdAt: new Date().toISOString()
    }
  ];
  fs.writeFileSync(BOOKINGS_FILE, JSON.stringify(seed, null, 2));
  return seed;
}

function saveBookings(data: any) {
  fs.writeFileSync(BOOKINGS_FILE, JSON.stringify(data, null, 2));
}

// Helper to read/save blocked dates
function getBlockedDates() {
  if (fs.existsSync(BLOCKED_DATES_FILE)) {
    try {
      return JSON.parse(fs.readFileSync(BLOCKED_DATES_FILE, 'utf-8'));
    } catch {
      return [];
    }
  }
  // Initialize standard booked dates (e.g., highly auspicious dates)
  const seed = ['2026-11-14', '2026-11-23', '2026-12-08', '2026-12-12'];
  fs.writeFileSync(BLOCKED_DATES_FILE, JSON.stringify(seed, null, 2));
  return seed;
}

function saveBlockedDates(data: string[]) {
  fs.writeFileSync(BLOCKED_DATES_FILE, JSON.stringify(data, null, 2));
}

// Lazy load Gemini AI Client to avoid application boot-level crashing
let aiClient: GoogleGenAI | null = null;
function getGeminiClient() {
  if (!aiClient) {
    const key = process.env.GEMINI_API_KEY;
    if (!key || key === 'MY_GEMINI_API_KEY') {
      throw new Error('GEMINI_API_KEY is not configured or holds a placeholder value. Please set up the GEMINI_API_KEY in the AI Studio Secrets panel.');
    }
    aiClient = new GoogleGenAI({ apiKey: key });
  }
  return aiClient;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // --- API ROUTE: Secure dynamic Bookings database queries ---
  app.get('/api/bookings', (req, res) => {
    try {
      const bList = getBookings();
      res.json(bList);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/bookings', (req, res) => {
    try {
      const { customerName, customerEmail, customerPhone, date, packageId, packageName, priceQuote, addons, venueAddress, notes } = req.body;
      
      const newBooking = {
        id: `ROHI-${Math.floor(10000 + Math.random() * 90000)}`,
        customerName,
        customerEmail,
        customerPhone,
        date,
        packageId,
        packageName,
        priceQuote: Number(priceQuote),
        addons: addons || [],
        venueAddress,
        status: 'pending',
        notes: notes || '',
        createdAt: new Date().toISOString()
      };

      const bList = getBookings();
      bList.unshift(newBooking);
      saveBookings(bList);

      // Also automatically mark the booked date in blocked dates so other users don't conflict!
      const currentBlocks = getBlockedDates();
      if (!currentBlocks.includes(date)) {
        currentBlocks.push(date);
        saveBlockedDates(currentBlocks);
      }

      res.status(201).json(newBooking);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.put('/api/bookings/:id', (req, res) => {
    try {
      const { id } = req.params;
      const { status } = req.body;

      const bList = getBookings();
      const bookingIdx = bList.findIndex((b: any) => b.id === id);

      if (bookingIdx === -1) {
        return res.status(404).json({ error: 'Inquiry record not found.' });
      }

      bList[bookingIdx].status = status;
      saveBookings(bList);
      res.json(bList[bookingIdx]);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.delete('/api/bookings/:id', (req, res) => {
    try {
      const { id } = req.params;
      const bList = getBookings();
      const filtered = bList.filter((b: any) => b.id !== id);
      saveBookings(filtered);
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- API ROUTE: Blocked Dates Sync ---
  app.get('/api/blocked-dates', (req, res) => {
    try {
      const dates = getBlockedDates();
      res.json(dates);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/blocked-dates', (req, res) => {
    try {
      const { date } = req.body;
      const dates = getBlockedDates();
      if (!dates.includes(date)) {
        dates.push(date);
        saveBlockedDates(dates);
      }
      res.json(dates);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.delete('/api/blocked-dates/:date', (req, res) => {
    try {
      const { date } = req.params;
      const dates = getBlockedDates();
      const filtered = dates.filter((d: string) => d !== date);
      saveBlockedDates(filtered);
      res.json(filtered);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- API ROUTE: Intelligent Gemini chat assistant coordinator ---
  app.post('/api/chat', async (req, res) => {
    try {
      const { message, history } = req.body;

      let client;
      try {
        client = getGeminiClient();
      } catch (authErr: any) {
        // Fallback response with beautiful helpful instructions if API Secret is not loaded yet
        return res.json({
          reply: `Nameste! I am currently running in offline demo mode since the Gemini API secret has not been configured in the Settings menu of your workspace yet.\n\nTo unlock fully intelligent Awadhi coordination, please open the AI Studio **Secrets / Environment panel** and supply your: \n\`GEMINI_API_KEY\`\n\n**To answer your query directly based on our current policies:**\n• We cover royal Lucknow shoots at **Bara Imambara, Dilkusha Ruins, Rumi Darwaza, Lebua Hazratganj, and the Gomti riverfront**.\n• We strongly advise emerald green, royal maroon, or golden ivory clothing to look absolute royalty against Lucknow white/beige sandstones.\n• Our base package is **₹45,000**, Nawabi Pre-wedding is **₹75,000**, and Shahi Wedding is **₹1,85,000**.`
        });
      }

      // Build context guidelines message to prep prompt
      const systemInstruction = `
You are the highly professional, polite, and welcoming AI Wedding & Portrait Photography Coordinator for "Rohi Studios" (also known as "Rohi Photography Lucknow" or "रोही फोटोग्राफी"), based at Shop No 10, Phoenix United Mall, Alambagh, Lucknow.
The lead photographer is Rohi (रोही भाई). Rohi has a stellar reputation of 4.9 stars from 85 verified Google Maps reviews.

IMPORTANT KNOWLEDGE BASES:
1. Physical studio location is Shop No 07, Phoenix United Mall, Near, Alambagh, Lucknow, Uttar Pradesh 226001. Contact phone is 090444 47714. Closes at 9:30 PM.
2. We offer 4 main pricing packages:
   - "Bridal Essentia" (₹45,000 for 1 Day focusing heavily on bridal solo portraiture, couture makeup close-ups, and family blessings)
   - "Nawabi Legacy (Pre-Wedding)" (₹75,000 for 1 Full Day outdoors with Drone coverage, custom Lucknow monument styling, 2-Min epic romantic highlight film)
   - "The Shahi Legacy" (₹1,85,000 for 2 Days, 2 senior photographers + 2 cinematographers, leather photo-book album, high-end 15-Minute documentary edit)
   - "The Emperor Collection" (₹3,20,000 for 3 Days, 3 photographers + 3 videographers, parent duplicates albums, Live streaming multicamera support for distant relatives)
3. Styling Tips for Lucknow Architecture (Dilkusha ruins, Bara Imambara, Rumi Darwaza):
   - Lucknow's monuments are built in tan, beige, and chalky grey sandstone tiles.
   - We highly advise couples NOT to wear beige or faded yellow, as they disappear in the sandstone backdrops.
   - Suggest: Deep royal reds, emerald green, crimson maroon, or deep sangeet dark blue. Ivory silk paired with gold look stunning.
4. Always speak extremely warmly. Greet with "Namaste" or "Hello". Use short, highly readable paragraphs or crisp bullet points.
`;

      // Structure conversation history for `@google/genai`
      const formattedHistory = (history || []).map((h: any) => ({
        role: h.role,
        parts: [{ text: h.text }]
      }));

      // Append user prompt
      const contents = [
        ...formattedHistory,
        { role: 'user', parts: [{ text: message }] }
      ];

      const modelResponse = await client.models.generateContent({
        model: 'gemini-2.5-flash',
        contents,
        config: {
          systemInstruction,
          temperature: 0.75,
          maxOutputTokens: 500
        }
      });

      const reply = modelResponse.text || "Namaste! Something went wrong while parsing the AI response. Can you repeat that for me?";
      res.json({ reply });

    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });


  // --- VITE MIDDLEWARE OR STATIC SERVICE CONFIGURATION ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Rohi Studios fullstack server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
