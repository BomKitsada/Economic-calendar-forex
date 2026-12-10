# ⚜ GOLD PULSE AI: XAUUSD Economic Calendar & Quantitative Direction Monitor

ระบบ Web Monitor ติดตามข่าวเศรษฐกิจสหรัฐฯ ระดับ High Impact และเครื่องมือวิเคราะห์ทิศทางราคาทองคำ (XAUUSD) ทันทีหลังตัวเลขประกาศ ออกแบบสำหรับ Senior Full-Stack Developer และ Quantitative Forex Trader

---

## 📁 โครงสร้างโปรเจกต์ (Project File Tree)

```
Economic calendar forex/
├── package.json          # จัดการ Dependencies (Express, Axios, CORS) และ Script สั่งรัน
├── server.js             # Node.js/Express Backend, Data Fetcher, Cache, Rule Engine & SSE
├── public/               # Frontend Client Application
│   ├── index.html        # โครงสร้าง Dashboard สไตล์ Trading Terminal
│   ├── style.css         # ดีไซน์ Dark Theme (Modern Cyber-Slate), Badges, Responsive UI
│   └── app.js            # นาฬิกาไทย/UTC, นับถอยหลัง, เสียงสังเคราะห์ Web Audio, เชื่อมต่อ SSE
├── README.md             # คู่มือการติดตั้ง คำสั่งรัน และคำอธิบาย Rule Engine
└── prompt.txt            # บันทึกโจทย์ความต้องการของระบบ
```

---

## ⚡ คุณสมบัติเด่นของระบบ (Key Features)

### 1. Data Fetching & Caching (Backend)
- ดึงข้อมูลจาก **Forex Factory Public Live Feed** (`https://nfs.faireconomy.media/ff_calendar_thisweek.json`) อัตโนมัติ
- กรองเฉพาะข่าว **USD ระดับ High Impact** ที่ส่งผลโดยตรงต่อราคาทองคำ (XAUUSD)
- ระบบ **Smart In-Memory Caching (TTL 60 วินาที)** ลดการยิง API ถี่เกินความจำเป็น
- ระบบ **Fallback Mock Engine อัจฉริยะ**: หากเครือข่ายออฟไลน์หรืออยู่นอกเวลาทำการ ระบบจะโหลดชุดข้อมูลจำลองเสมือนจริงให้ใช้งานได้ต่อเนื่องทันที

### 2. Rule Engine & Quantitative Decision Logic
- **Number Parsing Utility**: แปลงค่าตัวเลขจาก String ทุกรูปแบบ เช่น `254K`, `3.8%`, `-15K`, `1.2M`, `$2.5B`, `150,000` ให้เป็น Floating Number บริสุทธิ์
- **Standard Indicators (ตัวชี้วัดมาตรฐาน)**:
  - *Non-Farm Payrolls, CPI, PPI, Retail Sales, GDP, ISM PMI, Fed Funds Rate*
  - **Actual > Forecast**: USD แข็งค่า ➔ **XAUUSD SELL (Bearish Gold)** 🔴
  - **Actual < Forecast**: USD อ่อนค่า ➔ **XAUUSD BUY (Bullish Gold)** 🟢
- **Inverse Indicators (ตัวชี้วัดกลับทิศทาง)**:
  - *Unemployment Rate, Initial Jobless Claims, Continuing Claims*
  - **Actual > Forecast**: ตัวเลขอัตราว่างงานแย่ลง ➔ USD อ่อนค่า ➔ **XAUUSD BUY (Bullish Gold)** 🟢
  - **Actual < Forecast**: คนตกงานน้อยลง ➔ USD แข็งค่า ➔ **XAUUSD SELL (Bearish Gold)** 🔴
- **Simultaneous News & Mixed Data Resolution**:
  - เมื่อมีข่าวประกาศพร้อมกันที่เวลาเดียวกัน (เช่น 20:30 น. NFP + Unemployment Rate)
  - หากสัญญาณขัดแย้งกัน (เช่น NFP ดี แต่คนตกงานพุ่ง) ระบบจะประมวลผลเป็น **MIXED / HIGH VOLATILITY** ⚠️ พร้อมแนะนำให้เทรดเดอร์รอการปิดแท่งเทียน 15 นาทีเพื่อเลี่ยง Whipsaw

### 3. Dashboard UI & Real-Time Alerts (Frontend)
- **Dual Live Clock**: แสดงเวลาไทย (Asia/Bangkok, GMT+7) ควบคู่กับเวลาสากล (UTC) แบบวินาทีต่อวินาที
- **Next High-Impact Countdown Timer**: ตัวนับถอยหลังสู่วินาทีที่ตัวเลขสำคัญถัดไปจะประกาศ
- **Synthesized Audio Alert (Web Audio API)**:
  - สังเคราะห์เสียงเตือนความถี่สูงผ่านเบราว์เซอร์โดยตรง ไม่ต้องดาวน์โหลดไฟล์ MP3 ภายนอก หมดปัญหาเรื่อง 404 หรือโหลดช้า
  - แยกโทนเสียง: สัญญาณ BUY (Melodic Chime ขึ้น), สัญญาณ SELL (Descending Pulse), สัญญาณ MIXED (Tri-tone Warning)
  - มีปุ่มทดสอบเสียง และปุ่ม Mute/Unmute
- **Visual Alert**: แถบ Toast Notification แจ้งเตือน และ Row Glow Animation เมื่อมีตัวเลข Actual อัปเดตใหม่
- **Interactive Simulator Toolbar**: ปุ่มกดจำลองเหตุการณ์ข่าวสด (NFP Beat, CPI Miss, Mixed Data Conflict) เพื่อทดสอบ Rule Engine และระบบเสียงได้ทุกเวลา

---

## 🚀 วิธีการเปิดใช้งานง่ายๆ ใน 1 คลิก (1-Click Start Shortcut)

คุณสามารถเปิดใช้งานระบบได้สะดวกทันทีผ่าน 2 ช่องทาง:
1. **ผ่านไอคอนหน้าจอ Desktop**:
   - ดับเบิ้ลคลิกที่ชอร์ตคัต **`Gold Pulse Calendar`** บนหน้าจอ Desktop ของคุณ
2. **ผ่านไฟล์ในโฟลเดอร์โปรเจกต์**:
   - ดับเบิ้ลคลิกที่ไฟล์ **`start.bat`** ในโฟลเดอร์โปรเจกต์

> **ระบบจะทำงานอัตโนมัติ**: เริ่มต้นเซิร์ฟเวอร์ Node.js และเปิดหน้าเว็บเบราว์เซอร์ไปที่ `http://localhost:3000` ให้ทันทีโดยที่คุณไม่ต้องพิมพ์คำสั่งใดๆ ใน CMD!

---

## 🛠️ ขั้นตอนการติดตั้งและรันโปรเจกต์แบบ Manual (Installation & Run Guide)

### สิ่งที่ต้องมีในเครื่อง (Prerequisites):
- **Node.js** เวอร์ชัน 18 ขึ้นไป (สามารถตรวจสอบโดยเปิด CMD แล้วพิมพ์ `node -v`)

### คำสั่งสั่งรันผ่าน Command Prompt (CMD) หรือ PowerShell:

1. **เปิดหน้าต่าง Command Prompt (CMD) แล้วเข้าไปที่โฟลเดอร์โปรเจกต์**:
   ```cmd
   cd "C:\Users\Kitsa\Desktop\All Project\Economic calendar forex"
   ```

2. **ติดตั้ง Dependencies** (`express`, `axios`, `cors`):
   ```cmd
   npm install
   ```

3. **สั่งเริ่มการทำงานของเซิร์ฟเวอร์ (Start Server)**:
   ```cmd
   npm start
   ```
   *(หรือใช้คำสั่งสำหรับโหมดพัฒนา Hot-reload: `npm run dev`)*

4. **เปิดใช้งาน Web Monitor ในเบราว์เซอร์**:
   เปิด Google Chrome, Edge หรือเบราว์เซอร์ที่คุณต้องการ แล้วเข้าไปที่ URL:
   ```
   http://localhost:3000
   ```

---

## 🧪 การทดสอบระบบ (How to Test & Verify)

1. เมื่อเปิดหน้าเว็บครั้งแรก หากเบราว์เซอร์มีนโยบายบล็อกเสียงอัตโนมัติ จะมีแถบด้านบนให้คลิก **"เปิดเสียง (Enable Sound)"** หรือกดปุ่ม **"🎵 ทดสอบเสียง"** ที่มุมขวาบน
2. ทดสอบจำลองสถานการณ์ข่าวที่กล่อง **"ศูนย์จำลองเหตุการณ์ข่าว (Interactive Simulator)"**:
   - กดปุ่ม **Simulate: NFP Beat (+260K)**: ตรวจสอบว่าระบบส่งเสียงเตือน SELL, ขึ้นป้ายแดง `XAUUSD SELL`, และแสดงเหตุผลการวิเคราะห์
   - กดปุ่ม **Simulate: CPI Miss (0.0%)**: ตรวจสอบว่าระบบส่งเสียงเตือน BUY, ขึ้นป้ายเขียว `XAUUSD BUY`
   - กดปุ่ม **Simulate: Mixed Data Conflict**: ตรวจสอบว่าระบบส่งเสียงเตือน MIXED, ขึ้นป้ายเหลือง `MIXED / WAIT` เพื่อป้องกัน Whipsaw
   - กดปุ่ม **Reset Baseline**: เพื่อคืนค่าข้อมูลกลับสู่ค่าปกติ
3. คลิกปุ่ม **"🔍 วิเคราะห์"** ที่ตาราง เพื่อเปิดหน้าต่าง Popup ดูสูตรการคำนวณและคำแนะนำเชิง Quantitative สำหรับเทรดเดอร์ทองคำ
