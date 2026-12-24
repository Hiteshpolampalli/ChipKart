// Sample company, people, stock and orders. Dates are relative to the day it runs, so the demo always looks current.
// Orders go through the same tables and rules as real ones; analytics are computed from them, not hard-coded.
import { listText } from './validate.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, UPLOAD_DIR, addDays, all, db, get, nextComponentId, nextOrderId, run, sayDate, today } from './db.js';
import { hashPassword } from './auth.js';
import { processPhoto, savePhoto } from './files.js';
import { allocate, checkLevels, flagShort, move } from './inventory.js';
import { createInvoice } from './invoices.js';
import { raiseMismatch, settleMismatches } from './mismatches.js';
import { notify, staffFor } from './notify.js';
import { sheetRows, specSheet } from './specs.js';
import { markedLines, orderedSnapshot } from './verification.js';
import { STAGES } from './rules.js';

const PEOPLE = {
  ananya: ['admin', 'Ananya Rao', 'admin@soms.demo', 'Admin@2026', { title: 'Operations head', department: 'Management', phone: '+91 80 5550 0101' }],
  karthik: ['employee', 'Karthik Iyer', 'employee@soms.demo', 'Employee@2026', { title: 'Production engineer', department: 'Assembly', phone: '+91 80 5550 0112', permissions: { create: true, production: true, upload: true, stock: true, allOrders: false } }],
  meera: ['employee', 'Meera Nair', 'meera@soms.demo', 'Employee@2026', { title: 'Quality lead', department: 'Quality', phone: '+91 80 5550 0113', permissions: { create: true, production: true, upload: true, stock: false, allOrders: true } }],
  farhan: ['employee', 'Farhan Sheikh', 'farhan@soms.demo', 'Employee@2026', { title: 'Assembly technician', department: 'Assembly', phone: '+91 80 5550 0114', permissions: { create: true, production: true, upload: true, stock: false, allOrders: false } }],
  divya: ['employee', 'Divya Menon', 'divya@soms.demo', 'Employee@2026', { title: 'Stores and test engineer', department: 'Stores', phone: '+91 80 5550 0115', permissions: { create: true, production: true, upload: true, stock: true, allOrders: false } }],
  hitesh: ['customer', 'Hitesh', 'customer@soms.demo', 'Customer@2026', { company: 'Nandi Automation Systems', phone: '+91 80 5550 0210', address: '22, 3rd Cross, Electronic City Phase 1\nBengaluru, Karnataka 560100', gstin: '29BBBBB1111B1Z5' }],
  anumeha: ['customer', 'Anumeha', 'anumeha@soms.demo', 'Customer@2026', { company: 'BrightNest Homes', phone: '+91 22 5550 0260', address: '305, Andheri Kurla Road\nMumbai, Maharashtra 400059', gstin: '27GGGGG6666G1Z5' }],
  ganideep: ['customer', 'Ganideep', 'ganideep@soms.demo', 'Customer@2026', { company: 'Deccan Process Controls', phone: '+91 40 5550 0250', address: '9, IDA Cherlapally\nHyderabad, Telangana 500051', gstin: '36FFFFF5555F1Z5' }],
  haripriya: ['customer', 'Haripriya', 'haripriya@soms.demo', 'Customer@2026', { company: 'Coastal Agritech', phone: '+91 484 555 0230', address: '14, Kakkanad Tech Park Road\nKochi, Kerala 682030', gstin: '32DDDDD3333D1Z5' }],
  harshitha: ['customer', 'Harshitha', 'harshitha@soms.demo', 'Customer@2026', { company: 'Vertex Learning Kits', phone: '+91 821 555 0240', address: '61, Hebbal Industrial Area\nMysuru, Karnataka 570016', gstin: '29EEEEE4444E1Z5' }],
};

// key: [name, category, brand, model, supplier, location, unit cost, reorder level, closing stock]
const PARTS = {
  atmega: ['8-bit microcontroller, DIP-28', 'Microcontrollers', 'Microchip', 'ATmega328P-PU', 'Lakeview Components', 'A1-04', 182, 150, 640],
  atmega2560: ['8-bit microcontroller, 100-TQFP', 'Microcontrollers', 'Microchip', 'ATmega2560-16AU', 'Lakeview Components', 'A1-05', 910, 40, 32],
  stm32: ['ARM Cortex-M3 microcontroller', 'Microcontrollers', 'STMicroelectronics', 'STM32F103C8T6', 'Lakeview Components', 'A1-07', 148, 200, 520],
  rp2350: ['Dual-core microcontroller', 'Microcontrollers', 'Raspberry Pi', 'RP2350A', 'Orbit Semis', 'A1-09', 96, 100, 330],
  bcm: ['Quad-core application processor', 'Processors', 'Broadcom', 'BCM2711', 'Orbit Semis', 'A2-01', 1640, 25, 46],
  lpddr: ['LPDDR4 memory, 4 GB', 'Processors', 'Micron', 'MT53D1024M32', 'Orbit Semis', 'A2-02', 780, 25, 58],
  esp: ['Wi-Fi and Bluetooth module', 'Communication modules', 'Espressif', 'ESP32-WROOM-32E', 'Orbit Semis', 'B1-02', 236, 200, 940],
  sim: ['GSM/GPRS module', 'Communication modules', 'SIMCom', 'SIM900', 'Telelink Traders', 'B1-05', 690, 30, 18],
  dht: ['Temperature and humidity sensor', 'Sensors', 'Aosong', 'AM2302', 'Lakeview Components', 'B2-01', 168, 120, 410],
  ct: ['Current transformer, 100 A', 'Sensors', 'YHDC', 'TA12-100', 'Prabhat Electricals', 'B2-04', 74, 100, 260],
  res10k: ['Thick film resistor, 10 kΩ 0603', 'Resistors', 'Yageo', 'RC0603FR-0710KL', 'Lakeview Components', 'C1-01', 0.4, 5000, 28400],
  res220: ['Thick film resistor, 220 Ω 0603', 'Resistors', 'Yageo', 'RC0603FR-07220RL', 'Lakeview Components', 'C1-02', 0.4, 5000, 19750],
  cap100n: ['Ceramic capacitor, 100 nF 0603', 'Capacitors', 'Murata', 'GRM188R71H104KA93', 'Lakeview Components', 'C2-01', 0.9, 6000, 31200],
  cap470u: ['Electrolytic capacitor, 470 µF 35 V', 'Capacitors', 'Nichicon', 'UHE1V471MPD', 'Prabhat Electricals', 'C2-06', 14, 400, 380],
  pcb2: ['2-layer controller PCB', 'PCBs', 'Kadamba', 'KC-PCB-2L-R3', 'Peenya PCB Works', 'D1-01', 58, 150, 720],
  pcb6: ['6-layer single-board PCB', 'PCBs', 'Kadamba', 'KC-PCB-6L-R2', 'Peenya PCB Works', 'D1-03', 410, 30, 64],
  lcd: ['Character LCD panel, 16×2', 'Displays', 'MELT', 'MT-16S2H', 'Prabhat Electricals', 'D2-02', 205, 60, 0],
  seg: ['LED numeric display, amber', 'Displays', 'Kingbright', 'SA56-11YWA', 'Prabhat Electricals', 'D2-05', 38, 150, 610],
  cell: ['Lithium cell, 3.7 V 2600 mAh', 'Batteries', 'Samsung SDI', 'ICR18650-26J', 'Voltcare Energy', 'E1-01', 215, 80, 190],
  coin: ['Coin cell, 3 V', 'Batteries', 'Panasonic', 'CR2032', 'Voltcare Energy', 'E1-02', 16, 200, 870],
  hdr: ['Pin header, 40-way 2.54 mm', 'Connectors', 'Würth Elektronik', '61304011121', 'Lakeview Components', 'E2-01', 9, 500, 2350],
  usb: ['USB connector, micro-B', 'Connectors', 'Amphenol', '10118194-0001LF', 'Lakeview Components', 'E2-03', 21, 300, 1180],
  usbb: ['USB connector, type B', 'Connectors', 'TE Connectivity', '292304-1', 'Lakeview Components', 'E2-04', 33, 200, 640],
  term: ['Screw terminal, 3-way 5.08 mm', 'Connectors', 'Phoenix Contact', 'MKDS 1.5/3-5.08', 'Prabhat Electricals', 'E2-06', 34, 200, 240],
  relay: ['Power relay, 5 V 10 A', 'Electronic modules', 'Songle', 'SRD-05VDC-SL-C', 'Prabhat Electricals', 'F1-01', 29, 250, 1420],
  buck: ['Step-down converter module', 'Electronic modules', 'Texas Instruments', 'LM2596S-ADJ', 'Orbit Semis', 'F1-04', 62, 100, 295],
  psu24: ['Open-frame supply, 24 V 60 W', 'Power supply units', 'Mean Well', 'RPS-60-24', 'Voltcare Energy', 'F2-01', 1180, 15, 27],
  encl: ['DIN rail enclosure, 35 mm', 'Electronic modules', 'Phoenix Contact', 'ME MAX 22.5', 'Prabhat Electricals', 'F2-05', 260, 30, 52],
};

const s = (...a) => a.map((x) => { const i = x.indexOf(': '); return { label: x.slice(0, i), value: x.slice(i + 2) }; });
const PRODUCTS = {
  uno: ['Arduino Uno', 'Arduino', 'A000066 (R3)', 'Development Boards', 'Blue', '68.6 × 53.4 mm', s('Microcontroller: ATmega328P, DIP-28 in socket', 'Operating voltage: 5 V', 'Clock speed: 16 MHz', 'Digital I/O: 14 pins, 6 PWM', 'USB: Type-B'), 1240, { atmega: 1, pcb2: 1, usbb: 1, cap100n: 12, res10k: 8 }],
  mega: ['Arduino Mega Board', 'Arduino compatible', 'HW-888', 'Development Boards', 'Black', '101.5 × 53.3 mm', s('Microcontroller: ATmega2560', 'Operating voltage: 5 V', 'Digital I/O: 54 pins, 15 PWM', 'Analog inputs: 16', 'Flash memory: 256 KB'), 2150, { atmega2560: 1, pcb2: 1, usb: 1, cap100n: 18, hdr: 3 }],
  pi4: ['Raspberry Pi 4 Model B', 'Raspberry Pi', 'RPI4-MODBP-4GB', 'Development Boards', 'Green', '85 × 56 × 17 mm', s('Processor: BCM2711, quad-core 1.5 GHz', 'Memory: 4 GB LPDDR4', 'USB: 2 × USB 3.0, 2 × USB 2.0', 'Video: 2 × micro-HDMI, 4K', 'Power input: USB-C, 5 V 3 A'), 5450, { bcm: 1, lpddr: 1, pcb6: 1, hdr: 1, cap100n: 40 }],
  esp32: ['ESP32 Development Board', 'Espressif', 'ESP32-DevKit V1', 'Development Boards', 'Black', '51.5 × 28.5 mm', s('Module: ESP32-WROOM-32E', 'Pins: 30', 'Connectivity: Wi-Fi 802.11 b/g/n, Bluetooth 4.2', 'USB: Micro-B', 'Flash memory: 4 MB'), 465, { esp: 1, usb: 1, hdr: 1, cap100n: 10, res10k: 6 }],
  bluepill: ['STM32 Microcontroller Board', 'STMicroelectronics', 'STM32F103C8T6', 'Microcontroller Boards', 'Blue', '53 × 22.5 mm', s('Core: ARM Cortex-M3, 72 MHz', 'Flash memory: 64 KB', 'Operating voltage: 3.3 V', 'USB: Micro-B', 'Headers: Soldered, pins down'), 295, { stm32: 1, usb: 1, hdr: 1, cap100n: 8 }],
  pico2: ['Raspberry Pi Pico 2', 'Raspberry Pi', 'SC1631', 'Microcontroller Boards', 'Green', '51 × 21 mm', s('Microcontroller: RP2350, dual-core 150 MHz', 'Memory: 520 KB SRAM', 'Flash memory: 4 MB', 'USB: Micro-B', 'Headers: Not fitted'), 540, { rp2350: 1, usb: 1, cap100n: 14 }],
  lcd: ['LCD Display 16×2', 'MELT', 'MT-16S2H', 'Displays', 'Yellow-green backlight', '84 × 44 × 13 mm', s('Characters: 16 × 2', 'Backlight: Yellow-green LED', 'Interface: Parallel, 4 or 8 bit', 'Supply voltage: 5 V', 'Pins: 16, soldered header'), 385, { lcd: 1, hdr: 1, res220: 4 }],
  meter: ['Digital Display Unit', 'Kadamba', 'AD16-22DSV', 'Displays', 'Amber digits, grey body', '29 × 29 × 65 mm', s('Measures: Voltage and current, AC', 'Range: 50 to 500 V, 0 to 100 A', 'Mounting hole: 22 mm', 'Digits: Amber LED', 'Current transformer: Included'), 310, { seg: 2, ct: 1, pcb2: 1, res220: 6 }],
  digem: ['Panel Voltmeter Display', 'Siemens', 'DIGEM ff1B', 'Displays', 'Red digits, black bezel', '96 × 48 × 120 mm', s('Measures: DC voltage', 'Digits: 3.5, red LED', 'Supply: 230 V AC, 50 Hz', 'Panel cut-out: 92 × 45 mm'), 4650, { seg: 4, pcb2: 1, cap470u: 2, term: 2 }],
  dht: ['Temperature Sensor', 'Aosong', 'AM2302 (DHT22)', 'Sensors', 'White on black PCB', '42 × 15 mm', s('Range: −40 to 80 °C', 'Accuracy: ±0.5 °C', 'Humidity: 0 to 100% RH', 'Supply voltage: 3.3 to 6 V', 'Pins: 3, straight header'), 265, { dht: 1, pcb2: 1, res10k: 1, hdr: 1 }],
  dhtred: ['Temperature Sensor', 'Aosong', 'AM2302 (OC80 board)', 'Sensors', 'White on red PCB', '38 × 27 mm', s('Range: −40 to 80 °C', 'Accuracy: ±0.5 °C', 'Humidity: 0 to 100% RH', 'Supply voltage: 3.3 to 6 V', 'Pins: 3, right-angle header'), 280, { dht: 1, pcb2: 1, res10k: 1, hdr: 1 }],
  smart: ['Smart Home Controller', 'Kadamba', 'SHC-400', 'Smart Home', 'Matte white', '120 × 80 × 28 mm', s('Channels: 4 relays, 10 A each', 'Connectivity: Wi-Fi and Bluetooth', 'Input: 100 to 240 V AC', 'Local control: 4 wall-switch inputs', 'Backup clock: CR2032'), 3280, { esp: 1, relay: 4, pcb2: 1, buck: 1, coin: 1, term: 4 }],
  relay: ['Relay Switching Module', 'Songle', 'SRD-05VDC-SL-C', 'Smart Home', 'Blue relay, black PCB', '39 × 26 mm', s('Channels: 1', 'Coil voltage: 5 V DC', 'Contact rating: 10 A at 250 V AC', 'Terminals: 3-way screw', 'Pins: 3'), 72, { relay: 1, pcb2: 1, term: 1, res220: 2 }],
  psu60: ['DIN Rail Power Supply Unit', 'Mean Well', 'MDR-60-24', 'Power Supplies', 'White and blue', '40 × 90 × 100 mm', s('Output: 24 V DC, 2.5 A', 'Input: 100 to 240 V AC', 'Power: 60 W', 'Mounting: 35 mm DIN rail', 'Signal: DC OK relay contact'), 2480, { psu24: 1, encl: 1, cap470u: 3, term: 2 }],
  psu100: ['Electronic Power Supply Unit', 'Mean Well', 'HRP-100-24', 'Power Supplies', 'Silver, perforated cover', '159 × 97 × 38 mm', s('Output: 24 V DC, 4.5 A', 'Input: 85 to 264 V AC', 'Power: 108 W', 'Cooling: Free air', 'Protection: Overload, overvoltage, overtemperature'), 3950, { psu24: 1, cap470u: 6, term: 3 }],
  plc: ['Industrial Control Module', 'Panasonic', 'FP-XH C30T', 'Industrial Control', 'Light grey', '100 × 90 × 79 mm', s('Inputs: 16, 24 V DC', 'Outputs: 14, transistor', 'Supply voltage: 100 to 240 V AC', 'Mounting: 35 mm DIN rail', 'Ports: USB and RS-485'), 18900, { stm32: 1, pcb6: 1, encl: 1, relay: 6, term: 10, cap470u: 4 }],
  gsm: ['GSM Communication Module', 'SIMCom', 'SIM900 Shield', 'Communication Modules', 'Blue', '86 × 57 mm', s('Bands: 850, 900, 1800 and 1900 MHz', 'Antenna: External, SMA', 'SIM: Standard size', 'Supply voltage: 5 V, 2 A', 'Fits: Arduino Uno headers'), 1690, { sim: 1, pcb2: 1, cell: 1, cap470u: 1, hdr: 1 }],
};
const PHOTOS = {
  uno: [['uno-top', 'Top view'], ['uno-3', 'Microcontroller side']], unoclone: [['uno-04', 'Top view']], pi4: [['pi4-top', 'Top view, processor and ports'], ['pi4-side', 'Port side, USB 3.0 in blue']], pi3: [['pi3bp', 'Top view']],
  esp32: [['esp32', 'Top view with USB port']], lcdgreen: [['melt04', 'Front, backlight on'], ['melt07', 'Rear with part label'], ['melt10', 'Test pattern']], lcd: [['melt02', 'Front'], ['melt10', 'Test pattern']], psu100: [['psu-hrp', 'Unit with terminal block']],
  psu1a: [['psu-1a', 'Front label']], psu60: [['psu-25a', 'Front label, MDR-60-24']], relay: [['relay1', 'Top view']], plc: [['plc-pana', 'Mounted and wired on the test rail']], gsm: [['sim900', 'Assembled with antenna']],
  dht: [['dht-am', 'Front'], ['dht-pcb', 'Rear']], dhtred: [['dht3', 'Front']], mega: [['mega888', 'Top view'], ['mega888r', 'Rear view']], meter: [['meter', 'Front with transformer'], ['meter2', 'Side view']], bluepill: [['bluepill', 'Board with supplied headers']], digem: [['digem', 'Front and rating plate']], pico2: [['pico2', 'Top view']],
};

const OK = { decision: 'approved' };
// [customer, product, qty, priority, employee, ordered, due (days from today), stage, extras]
const ORDERS = [
  ['harshitha', 'uno', 180, 'Medium', 'farhan', -172, -154, 9, { delivered: -155, a: [{ ph: 'uno', ...OK, h: 20 }], fb: [5, 5, 5, 'Every board matched the sample. Our students started on time.', 'A printed pin map in each box would help.', 'Thank you, Harshitha. Pin map cards now ship with every Uno order.'] }],
  ['ganideep', 'meter', 260, 'Low', 'divya', -164, -140, 9, { delivered: -142, a: [{ ph: 'meter', ...OK, h: 31 }] }],
  ['anumeha', 'relay', 600, 'Medium', 'karthik', -158, -143, 9, { delivered: -141, a: [{ ph: 'relay', ...OK, h: 9 }], fb: [4, 5, 3, 'Good quality relays. The courier was two days late.', '', ''] }],
  ['hitesh', 'uno', 90, 'High', 'karthik', -139, -120, 9, { delivered: -122, a: [
    { ph: 'unoclone', model: 'UNO R3 (SMD)', specs: { Microcontroller: 'ATmega328P, surface mount' }, d: 'Uno R3 boards from the September batch.', decision: 'rejected', reason: 'Specification does not match', comment: 'We ordered the version with the socketed DIP chip so we can swap it. This board has a surface-mount chip.', h: 6, marks: { 'Model number': 'differ', Microcontroller: 'differ', Colour: 'match' }, reply: 'You are right, stores picked the SMD variant. We are rebuilding with the DIP-28 socket.' },
    { ph: 'uno', ...OK, h: 5, comment: 'This is the right board. Thank you for the quick fix.' }],
    fb: [5, 5, 4, 'The photo check caught the wrong chip before it reached us. That saved a week of rework.', 'Show the chip marking close up by default.', 'Glad it helped. We added a close-up shot to our photo checklist.'] }],
  ['haripriya', 'dht', 420, 'Medium', 'meera', -133, -112, 9, { delivered: -114, a: [{ ph: 'dht', ...OK, h: 26 }] }],
  ['anumeha', 'psu100', 24, 'High', 'divya', -128, -108, 9, { delivered: -103, a: [{ ph: 'psu100', ...OK, h: 44 }], fb: [3, 4, 2, 'Supplies work well but arrived five days after the promised date.', 'Tell us earlier when a date slips.', 'Apologies for the delay, Anumeha. You will now get a notification as soon as a date is at risk.'] }],
  ['harshitha', 'mega', 70, 'Medium', 'farhan', -109, -92, 9, { delivered: -93, a: [{ ph: 'mega', ...OK, h: 14 }] }],
  ['ganideep', 'plc', 5, 'Critical', 'karthik', -104, -84, 9, { delivered: -86, a: [{ ph: 'plc', ...OK, h: 7 }], fb: [5, 5, 5, 'Wired and tested before dispatch. Commissioning took one afternoon.', '', ''] }],
  ['harshitha', 'pico2', 240, 'Medium', 'meera', -98, -80, 9, { delivered: -81, a: [{ ph: 'pico2', ...OK, h: 18 }] }],
  ['ganideep', 'lcd', 110, 'Low', 'divya', -92, -73, 9, { delivered: -74, a: [{ ph: 'lcd', ...OK, h: 29 }] }],
  ['haripriya', 'gsm', 45, 'High', 'karthik', -77, -58, 9, { delivered: -56, a: [
    { ph: 'gsm', d: 'SIM900 shields with antenna fitted.', decision: 'modification', comment: 'Please add thread-lock to the SMA connector. These go on moving pumps.', h: 12, reply: 'Done. All 45 connectors are locked and marked with paint.' }, { ph: 'gsm', ...OK, h: 9 }],
    fb: [4, 5, 4, 'The change we asked for was done properly on every unit.', '', ''] }],
  ['anumeha', 'esp32', 380, 'High', 'farhan', -72, -55, 9, { swap: ['esp', 'ESP32-WROOM-32D', 'The reel in bay B1-02 is the older D version.'], delivered: -57, a: [{ ph: 'esp32', ...OK, h: 11 }] }],
  ['hitesh', 'dhtred', 160, 'Medium', 'meera', -66, -48, 9, { delivered: -49, a: [{ ph: 'dhtred', ...OK, h: 16 }] }],
  ['haripriya', 'pi4', 18, 'High', 'karthik', -61, -45, 9, { delivered: -46, a: [{ ph: 'pi4', ...OK, h: 8 }], fb: [5, 5, 5, 'Correct 4 GB boards, packed very well.', '', ''] }],
  ['anumeha', 'bluepill', 300, 'Medium', 'divya', -57, -38, 9, { delivered: -39, a: [{ ph: 'bluepill', specs: { Headers: 'Supplied loose' }, ...OK, h: 22, comment: 'Loose headers are fine for this batch.' }], unpaid: true }],
  ['harshitha', 'uno', 150, 'Medium', 'farhan', -49, -31, 9, { delivered: -32, a: [{ ph: 'uno', ...OK, h: 13 }], unpaid: true }],
  ['ganideep', 'psu60', 30, 'High', 'divya', -45, -27, 9, { delivered: -24, a: [{ ph: 'psu60', ...OK, h: 38 }], fb: [4, 5, 3, 'All 30 supplies are running well in our panels. They came three days late.', 'Call us if a delivery date moves.', ''] }],
  ['haripriya', 'relay', 500, 'Low', 'farhan', -40, -22, 9, { delivered: -23, a: [{ ph: 'relay', ...OK, h: 15 }], unpaid: true, fb: [5, 5, 5, 'Neatly packed in trays of 25, which made counting easy.', '', 'Thank you, Haripriya. We will pack all relay orders that way.'] }],
  ['hitesh', 'relay', 250, 'Medium', 'karthik', -36, -17, 9, { delivered: -18, a: [{ ph: 'relay', ...OK, h: 10 }], unpaid: true }],
  ['ganideep', 'meter', 300, 'Medium', 'meera', -31, 1, 8, { dispatched: -1, a: [{ ph: 'meter', ...OK, h: 21 }], unpaid: true }],

  ['hitesh', 'psu60', 25, 'High', 'divya', -27, 3, 7, { a: [
    { ph: 'psu1a', at: -8, model: 'MDR-20-24', specs: { Output: '24 V DC, 1.0 A', Power: '24 W' }, d: '24 V DIN rail supplies, burn-in tested for 4 hours.', decision: 'rejected', reason: 'Wrong product or model', comment: 'The label says 24 V / 1.0 A. Our order is for the 2.5 A unit, MDR-60-24.', h: 4, marks: { 'Model number': 'differ', Output: 'differ', Input: 'match', Mounting: 'match' }, reply: 'Confirmed, the 1 A units were on the wrong shelf. Rebuilding with MDR-60-24.' },
    { ph: 'psu60', at: -3, d: 'Corrected units, model MDR-60-24, 2.5 A output. Load tested at 60 W.', ...OK, h: 7, comment: 'Label is correct now.' }] }],
  ['harshitha', 'bluepill', 200, 'Medium', 'meera', -24, 6, 6, { a: [{ ph: 'bluepill', at: -3, specs: { Headers: 'Supplied loose' }, d: 'STM32F103C8T6 boards with yellow headers.', decision: 'modification', comment: 'We need the headers soldered on, pins facing down. In the photo they are loose. Please solder both rows and send a new photo.', h: 9, marks: { 'Model number': 'match', Headers: 'differ' } }] }],
  ['harshitha', 'mega', 60, 'High', 'farhan', -22, 4, 6, { a: [{ ph: 'mega', at: -4, d: 'Black Mega 2560 boards. Bootloader flashed and tested.' }] }],
  ['hitesh', 'pi4', 40, 'High', 'karthik', -20, 5, 6, { req: 'Board must be the 4 GB version. Two micro-HDMI ports are needed for our dual-display kiosk. Individual antistatic bags.', a: [
    { ph: 'pi3', at: -5, model: 'Raspberry Pi 3 Model B+', specs: { Processor: 'BCM2837B0, quad-core 1.4 GHz', Memory: '1 GB LPDDR2', USB: '4 × USB 2.0', Video: '1 × HDMI', 'Power input': 'Micro-USB, 5 V 2.5 A' }, d: 'Raspberry Pi boards, tested and ready to pack.', decision: 'rejected', reason: 'Wrong product or model', comment: 'This is a Pi 3 B+. It has one full-size HDMI port and no USB 3.0. We ordered the Pi 4 Model B, 4 GB.', h: 5, marks: { 'Model number': 'differ', Video: 'differ', USB: 'differ', Dimensions: 'match', Colour: 'match' }, reply: 'You are right, and we are sorry. The two boards share a shelf. The Pi 4 units are in assembly and we will send new photos.' },
    { ph: 'pi4', at: -1, d: 'Raspberry Pi 4 Model B, 4 GB. All 40 boards booted and checked for dual display output.', n: 'Replaces the Pi 3 B+ boards from the first upload. Each board is in its own antistatic bag.' }] }],
  ['harshitha', 'esp32', 220, 'Medium', 'divya', -19, 1, 8, { dispatched: -1, a: [{ ph: 'esp32', d: 'ESP32 DevKit V1 boards, 30 pins. Wi-Fi and Bluetooth checked on every board.', ...OK, h: 8, comment: 'Same board as our sample.' }], unpaid: true }],
  ['anumeha', 'lcd', 150, 'High', 'karthik', -18, 2, 6, { placed: true, sp: [{ was: { Colour: 'Yellow-green backlight', Backlight: 'Yellow-green LED' }, want: { Colour: 'Blue backlight, white text', Backlight: 'Blue LED, white characters' }, comment: 'We need blue. Green cannot be read behind our tinted panel.' }], colour: 'Blue backlight, white text', specs: { Backlight: 'Blue LED, white characters' }, req: 'Blue backlight only. These go behind a tinted panel where green is not readable.', a: [{ ph: 'lcdgreen', at: -2, model: 'MT-16S2H-2YLG', colour: 'Yellow-green backlight', specs: { Backlight: 'Yellow-green LED' }, d: '16×2 character displays, all pixels tested.', decision: 'rejected', reason: 'Wrong colour or finish', comment: 'The backlight is yellow-green. We ordered blue with white characters.', h: 3, marks: { Colour: 'differ', Backlight: 'differ', Characters: 'match' } }] }],
  ['anumeha', 'meter', 120, 'High', 'meera', -17, 4, 6, { req: 'Amber digits only, to match the panels already fitted in our show flats.', a: [{ ph: 'meter', at: -2, d: 'Voltage and current displays with amber digits. Calibrated against a reference meter.', n: 'One current transformer is packed with each display.' }] }],
  ['ganideep', 'plc', 6, 'Critical', 'karthik', -16, 2, 6, { req: 'Program version 3.2 preloaded. Terminal labels in English.', a: [{ ph: 'plc', at: -1, d: 'FP-XH C30T wired on our test rail. Program 3.2 loaded and all inputs checked.', n: 'The photo shows the unit on our test rail. It ships without the test wiring.' }] }],
  ['haripriya', 'dht', 200, 'Medium', 'farhan', -16, 6, 6, { req: 'Straight header pins, so the sensors fit our greenhouse enclosures.', a: [{ ph: 'dht', at: -1, d: 'AM2302 sensors on the black board with straight pins. Compared with a reference thermometer at 25 °C.' }] }],
  ['anumeha', 'esp32', 500, 'High', 'karthik', -14, 7, 5, { qc: 'passed', qcNote: 'Sample of 32 boards passed Wi-Fi range and pin tests' }],
  ['ganideep', 'digem', 15, 'Medium', 'meera', -13, 8, 5, {}],
  ['harshitha', 'pico2', 120, 'Medium', 'farhan', -15, -2, 4, { progress: 45, pdue: -5 }],
  ['hitesh', 'smart', 35, 'Critical', 'karthik', -11, 6, 4, { progress: 65, pdue: 3, req: 'Pre-pair each controller with the Nandi mobile app. White enclosure, no logo.' }],
  ['haripriya', 'pi4', 12, 'Medium', 'divya', -8, 12, 4, { sp: [{ was: { 'Model number': 'RPI4-MODBP-4GB', Memory: '4 GB LPDDR4' }, want: { Memory: '8 GB LPDDR4' }, comment: 'This one is the 8 GB board, not the 4 GB board from our last order.' }], progress: 20, pdue: 8, model: 'RPI4-MODBP-8GB', specs: { Memory: '8 GB LPDDR4' } }],
  ['anumeha', 'dhtred', 300, 'Medium', 'farhan', -9, 5, 4, { progress: 70, pdue: 2 }],
  ['ganideep', 'relay', 350, 'Low', 'karthik', -8, 10, 4, { progress: 35, pdue: 6 }],
  ['haripriya', 'gsm', 60, 'High', 'divya', -6, 11, 3, { checks: { pcb2: 'ok', cell: 'ok', hdr: 'ok' }, req: 'Thread-lock on the SMA connector, as in our last order.' }],
  ['ganideep', 'meter', 80, 'Medium', 'divya', -5, 14, 3, { checks: { seg: 'ok', pcb2: 'ok', ct: ['TA12-200, 200 A', 'The box in bay B2-04 is labelled 100 A, but the parts inside are marked 200 A. The reading would be wrong.'] } }],
  ['anumeha', 'psu100', 20, 'Low', 'meera', -4, 18, 2, { now: 'pending' }],
  ['harshitha', 'uno', 140, 'High', 'karthik', -3, 15, 2, { now: 'pending', req: 'Socketed DIP chip, as in our last two orders.', sp: [{ was: { Microcontroller: 'ATmega328P, surface mount' }, want: { Microcontroller: 'ATmega328P, DIP-28 in socket' }, comment: 'The chip has to be in a socket, as in our last two orders.' }] }],
  ['haripriya', 'esp32', 150, 'Medium', null, -2, 16, 1, { placed: true, model: 'ESP32-DevKitC-32E', specs: { Pins: '38' }, dims: '54.4 × 27.9 mm' }],
  ['anumeha', 'relay', 400, 'Low', null, -1, 20, 1, { placed: true }],
  ['hitesh', 'bluepill', 100, 'Medium', null, -1, 19, 1, { placed: true, req: 'Headers soldered, pins facing down.' }],
  ['hitesh', 'esp32', 90, 'Medium', 'divya', -1, 17, 2, { placed: true, now: 'changes', sp: [{ want: { 'Model number': 'ESP32-DevKitC-32E', Pins: '38' }, comment: 'Our carrier board has 38 holes, so the 30-pin board does not fit. Please change it before you build anything.' }] }],
  ['hitesh', 'meter', 40, 'Medium', 'meera', -1, 21, 2, { now: 'pending', message: 'Please check the range. Your last panels used the 100 A version.' }],
  ['ganideep', 'psu60', 18, 'High', 'karthik', -1, 16, 2, { now: 'pending', req: 'MDR-60-24 only, the 2.5 A unit.' }],
  ['haripriya', 'relay', 120, 'Medium', 'farhan', -1, 19, 2, { placed: true, now: 'pending' }],
];

// In demo mode a newly registered customer gets these, so that no page is empty. Same layout as above.
const STARTER = [
  ['me', 'uno', 60, 'Medium', 'karthik', -52, -34, 9, { delivered: -35, a: [{ ph: 'uno', ...OK, h: 12 }], fb: [5, 5, 4, 'Every board worked first time.', '', 'Thank you. We are glad they worked well.'] }],
  ['me', 'relay', 150, 'Low', 'farhan', -36, -17, 9, { delivered: -18, a: [{ ph: 'relay', ...OK, h: 9 }], unpaid: true }],
  ['me', 'esp32', 80, 'Medium', 'divya', -21, 1, 8, { dispatched: -1, a: [
    { ph: 'esp32', d: 'ESP32 DevKit V1 boards.', decision: 'modification', comment: 'Please pack each board in its own antistatic bag.', h: 6, reply: 'Done. All 80 boards are bagged one by one.' }, { ph: 'esp32', ...OK, h: 4 }], unpaid: true }],
  ['me', 'pi4', 10, 'High', 'karthik', -18, 5, 6, { a: [
    { ph: 'pi3', at: -5, model: 'Raspberry Pi 3 Model B+', specs: { Processor: 'BCM2837B0, quad-core 1.4 GHz', Memory: '1 GB LPDDR2', USB: '4 × USB 2.0', Video: '1 × HDMI', 'Power input': 'Micro-USB, 5 V 2.5 A' }, d: 'Raspberry Pi boards, tested.', decision: 'rejected', reason: 'Wrong product or model', comment: 'This is a Pi 3 B+. We ordered the Pi 4 Model B.', h: 5, marks: { 'Model number': 'differ', Video: 'differ', USB: 'differ' }, reply: 'You are right. We are building the Pi 4 boards now and will send new photos.' },
    { ph: 'pi4', at: -1, d: 'Raspberry Pi 4 Model B, 4 GB. All 10 boards booted and tested.', n: 'Replaces the Pi 3 B+ boards from the first upload.' }] }],
  ['me', 'dht', 100, 'Low', 'meera', -9, 8, 4, { progress: 55, pdue: 4 }],
  ['me', 'bluepill', 50, 'Low', 'karthik', -2, 18, 2, { now: 'pending' }],
];

const cache = {};
/** Clock and photo helpers shared by the full seed and the starter orders. */
async function toolkit(orders, more = []) {
  const T0 = Date.now();
  let tick = 0;
  /** Office-hours timestamp n days from today, never in the future. */
  const at = (n, hour = 10, min = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + Math.floor(n));
    d.setHours(hour, min, 0, 0);
    return new Date(Math.min(d, T0 - 6 * 6e4 - (40 - (tick = (tick + 1) % 40)) * 9e4)).toISOString();
  };
  const plusHours = (iso, h) => new Date(Math.min(new Date(iso).getTime() + h * 36e5, T0 - 12 * 6e4)).toISOString();

  const used = new Set([...more, ...orders.flatMap((o) => (o[8].a || []).flatMap((a) => PHOTOS[a.ph].map(([file]) => file)))]);
  for (const file of used) cache[file] ||= await processPhoto(fs.readFileSync(path.join(ROOT, 'server/seed-images', `${file}.jpg`)), `${file}.jpg`);
  const photo = (file, orderId, when) => savePhoto({ ...cache[file], id: crypto.randomBytes(12).toString('hex') }, orderId, when);
  return { at, plusHours, photo };
}

/** Products customers can order from. Each one carries its bill of materials, so a new order starts with the right components. */
const cover = (key) => PHOTOS[key]?.[0][0];
function addCatalogue(C, { at, photo }) {
  for (const [key, [name, brand, model, category, colour, dims, specs, price, bom]] of Object.entries(PRODUCTS))
    run('INSERT INTO products (name, brand, model, category, colour, dimensions, specs, unit_price, parts, photo, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      name, brand, model, category, colour, dims, JSON.stringify(specs), price, JSON.stringify(Object.entries(bom).map(([p, per]) => ({ id: C[p], per }))), cover(key) ? photo(cover(key), null, at(-180)) : null, at(-180), at(-180));
}

/** Writes orders with their history, verifications, photos, invoices and reviews. Returns the parts each one used. */
function addOrders(defs, U, C, { at, plusHours, photo }) {
  const issues = [];
  const made = [];
  for (const [cust, prod, qty, priority, emp, od, dd, stage, x] of defs) {
    const [name, brand, model, category, colour, dims, specs, price, bom] = PRODUCTS[prod];
    const c = get('SELECT * FROM users WHERE id = ?', U[cust].id);
    const e = emp && U[emp];
    const orderDate = addDays(today(), od);
    const id = nextOrderId(orderDate);
    const oSpecs = specs.map((r) => ({ ...r, value: x.specs?.[r.label] ?? r.value }));
    const late = stage === 9 ? x.delivered : 0;
    const start = Math.min(od + 3, -1);
    const lastAttempt = x.a?.at(-1);
    const firstUp = x.a ? x.a[0].at ?? (x.delivered ?? x.dispatched) - 3 - (x.a.length - 1) * 2 : null;
    const built = stage >= 5 ? (firstUp ?? -1) - 1 : null;
    const pdue = addDays(today(), x.pdue ?? (built != null ? built + (late && x.delivered > dd ? -2 : 1) : dd - 4));
    const vs = !x.a ? 'none' : lastAttempt.decision || 'pending';
    const spec = stage >= 3 ? 'confirmed' : x.now || 'none';
    run(`INSERT INTO orders (id, customer_id, contact_name, contact_email, contact_phone, product_name, brand, model, category, colour, dimensions, specs, requirements, quantity, unit_price, order_date, due_date, priority, employee_id,
        stage, progress, qc_status, qc_note, production_start, production_due, verification_status, dispatched_at, delivered_at, tracking, consumed, created_at, updated_at, spec_status, placed_by, created_by, product_id)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id, c.id, c.name, c.email, c.phone, name, brand, x.model || model, category, x.colour || colour, x.dims || dims, JSON.stringify(oSpecs), x.req || '', qty, price, orderDate, addDays(today(), dd), priority, e?.id || null,
      stage, stage > 4 ? 100 : x.progress || 0, stage > 5 ? 'passed' : x.qc || 'pending', x.qcNote || '', stage >= 4 ? addDays(today(), start) : null, pdue, vs,
      stage >= 8 ? at(x.dispatched ?? x.delivered - 1, 15) : null, stage === 9 ? at(x.delivered, 13) : null, stage >= 8 ? `BLR${String(4180000 + made.length * 1373)}` : '', stage >= 4 ? 1 : 0, at(od, 10, 15), at(-1, 16),
      spec, x.placed ? 'customer' : 'staff', x.placed ? c.id : U.ananya.id, get('SELECT id FROM products WHERE brand = ? AND model = ?', brand, model)?.id || null);
    const o = { id, employee_id: e?.id, customer_id: c.id, who: c.name, contact: c, name, od, dd, stage, x, consumed: stage >= 4 ? 1 : 0 };
    made.push(o);
    for (const [part, per] of Object.entries(bom)) {
      if (!C[part]) continue;
      run('INSERT INTO order_components (order_id, component_id, required) VALUES (?,?,?)', id, C[part], per * qty);
      const check = stage >= 4 ? 'ok' : x.checks?.[part];
      if (check) run('UPDATE order_components SET check_status = ?, check_name = ?, check_at = ? WHERE order_id = ? AND component_id = ?', check === 'ok' ? 'ok' : 'mismatch', e.name, stage >= 4 ? at(start, 9, 20) : at(-1, 15), id, C[part]);
      if (stage >= 4) issues.push({ part, qty: per * qty, id, when: at(start, 9, 40), who: e.name });
    }
    const H = (when, actor, kind, text) => run('INSERT INTO order_history (order_id, actor_name, actor_role, kind, text, created_at) VALUES (?,?,?,?,?,?)', id, actor?.name || 'ChipKart', actor?.role || 'system', kind, text, when);
    H(at(od, 10, 15), x.placed ? U[cust] : U.ananya, 'status', x.placed ? 'Order placed in the customer portal' : 'Order received');
    if (e) H(at(od, 10, 40), U.ananya, 'internal', `Assigned to ${e.name}`);
    // Specification rounds: corrections the customer asked for, then the one they confirmed or still have to answer.
    if (stage >= 2) H(at(Math.min(od + 1, -1), 11), U.ananya, 'status', STAGES[1].label);
    const full = get('SELECT * FROM orders WHERE id = ?', id);
    let clock = at(Math.min(od + 1, -1), 11);
    const rounds = [...(x.sp || []).map((r) => ({ ...r, status: 'changes' })), ...(spec === 'confirmed' || spec === 'pending' ? [{ status: spec }] : [])];
    rounds.forEach((r, i) => {
      const sheet = specSheet(full);
      if (r.was) for (const [k, v] of Object.entries(r.was)) k === 'Colour' ? (sheet.colour = v) : k === 'Model number' ? (sheet.model = v) : (sheet.specs = sheet.specs.map((q) => (q.label === k ? { ...q, value: v } : q)));
      const sent = clock, done = r.status === 'pending' ? null : plusHours(sent, r.status === 'changes' ? 2 : 3);
      const rows = sheetRows(sheet), want = r.want || {};
      const marks = done ? Object.fromEntries(rows.map(([k]) => [k, k in want ? 'differ' : 'match'])) : {};
      const rid = run('INSERT INTO spec_reviews (order_id, round, status, sheet, message, sent_name, sent_at, due_at, marks, wanted, comment, decided_name, decided_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
        id, i + 1, r.status, JSON.stringify(sheet), i ? 'Corrected as you asked.' : x.message || '', U.ananya.name, sent, addDays(sent, 3), JSON.stringify(marks), JSON.stringify(want), r.comment || '', done && c.name, done).lastInsertRowid;
      H(sent, U.ananya, 'spec', i ? 'Updated specification sent to the customer' : 'Specification sent to the customer');
      if (r.status === 'confirmed') {
        H(done, U[cust], 'spec', 'Customer confirmed the specification');
        H(done, null, 'status', STAGES[2].label);
        settleMismatches(id, 'specification', `${c.name} confirmed the updated specification`, { at: done });
      } else if (r.status === 'changes') {
        const items = rows.filter(([k]) => k in want).map(([label, ordered]) => ({ label, ordered, found: want[label] }));
        const names = items.map((q) => q.label).join(', '), subject = listText(items.map((q) => q.label));
        H(done, U[cust], 'spec', `Customer asked to correct the specification: ${names}`);
        raiseMismatch(id, 'specification', rid, { title: `${subject} ${items.length > 1 ? 'do' : 'does'} not match what the customer needs`, note: r.comment, items }, { name: c.name, role: 'customer' }, done);
        clock = plusHours(done, 1);
      }
      o.spec = { status: r.status, sent, done, items: Object.entries(want), note: r.comment };
    });
    const wrong = x.swap ? [x.swap] : Object.entries(x.checks || {}).filter(([, v]) => v !== 'ok').map(([k, v]) => [k, ...v]);
    for (const [part, found, note] of wrong) {
      const p = get('SELECT * FROM components WHERE id = ?', C[part]);
      const when = x.swap ? at(start - 1, 15) : at(-1, 15);
      raiseMismatch(id, 'component', p.id, { title: `${p.name} is not the one ordered`, note, items: [{ label: p.name, ordered: `${p.brand} ${p.model}`, found }] }, e, when);
      H(when, e, 'internal', `Component mismatch: ${p.name}. Ordered ${p.model}, found ${found}`);
      if (x.swap) settleMismatches(id, 'component', `${e.name} checked it again and it is correct`, { at: at(start, 9, 20) });
      else o.wrong = { when, name: p.name, model: p.model, found };
    }
    if (stage >= 4) H(at(start, 9, 40), e, 'status', STAGES[3].label);
    if (stage === 4 && x.progress) H(at(-1, 17), e, 'progress', `Production ${x.progress}% complete`);
    if (stage >= 5) { H(at(built, 11), e, 'status', STAGES[4].label); if (stage > 5 || x.qc) H(at(built, 15, 30), U.meera, 'internal', `Quality inspection passed${x.qcNote ? `: ${x.qcNote}` : ''}`); }

    (x.a || []).forEach((a, i) => {
      const sent = at(a.at ?? firstUp + i * 2, 10, 30);
      const decided = a.decision ? plusHours(sent, a.h) : null;
      const actual = oSpecs.map((r) => ({ label: r.label, value: a.specs?.[r.label] ?? r.value }));
      const v = run(`INSERT INTO verifications (order_id, attempt, status, model, colour, dimensions, specs, description, notes, ordered, submitted_by, submitted_name, submitted_at, due_at, opened_at, decided_by, decided_name, decided_at, reason, comment, marks) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        id, i + 1, a.decision || 'pending', a.model || full.model, a.colour || full.colour, full.dimensions, JSON.stringify(actual), a.d || `${qty} units built, inspected and ready to pack.`, a.n || '', JSON.stringify(orderedSnapshot(full)),
        e.id, e.name, sent, addDays(sent, 3), decided && plusHours(decided, -0.4), decided && c.id, decided && c.name, decided, a.reason || (a.decision === 'modification' ? 'Changes requested' : ''), a.comment || '',
        JSON.stringify(a.marks || (a.decision === 'approved' ? Object.fromEntries(['Model number', 'Colour', ...actual.map((r) => r.label)].map((k) => [k, 'match'])) : {}))).lastInsertRowid;
      PHOTOS[a.ph].forEach(([file, cap], n) => run('INSERT INTO verification_photos (verification_id, file_id, caption, sort) VALUES (?,?,?,?)', v, photo(file, id, sent), cap, n));
      H(sent, e, 'verification', i ? `Corrected product sent for verification (attempt ${i + 1})` : 'Product sent to the customer for verification');
      if (decided) H(decided, U[cust], 'verification', { approved: `Customer approved the product${a.comment ? `: ${a.comment}` : ''}`, rejected: `Customer rejected the product. ${a.reason}: ${a.comment}`, modification: `Customer requested modifications: ${a.comment}` }[a.decision]);
      if (decided) {
        settleMismatches(id, 'product', a.decision === 'approved' ? `${c.name} approved the corrected product` : 'Replaced by a newer decision', { at: decided });
        if (a.decision !== 'approved') raiseMismatch(id, 'product', v, { title: a.decision === 'rejected' ? `Product rejected: ${a.reason.toLowerCase()}` : 'Customer asked for changes to the product', note: a.comment, items: markedLines(orderedSnapshot(full), { model: a.model || full.model, colour: a.colour || full.colour, dimensions: full.dimensions, specs: actual }, a.marks || {}) }, { name: c.name, role: 'customer' }, decided);
      }
      if (a.reply) run('INSERT INTO verification_messages (verification_id, author_id, author_name, author_role, text, created_at) VALUES (?,?,?,?,?,?)', v, e.id, e.name, 'employee', a.reply, plusHours(decided, 2));
      if (a.decision === 'approved' && stage >= 7) H(decided, null, 'status', STAGES[6].label);
      o.last = { sent, decided, a, i };
    });
    if (stage >= 8) H(at(x.dispatched ?? x.delivered - 1, 15), e, 'status', STAGES[7].label);
    if (stage === 9) H(at(x.delivered, 13), e, 'status', STAGES[8].label);

    if (stage >= 8) {
      const d = addDays(today(), x.dispatched ?? x.delivered - 1);
      const inv = createInvoice(get('SELECT * FROM orders WHERE id = ?', id), { unit_price: price, tax_rate: 18, invoice_date: d, due_date: addDays(d, 15), status: x.unpaid ? 'Unpaid' : 'Paid', paid_at: x.unpaid ? null : at(Math.min((x.delivered ?? 0) + 9, -1), 12) });
      run('UPDATE invoices SET created_at = ? WHERE id = ?', at(x.dispatched ?? x.delivered - 1, 16), inv);
    }
    if (x.fb) {
      const [ov, qu, de, text, sug, resp] = x.fb;
      run('INSERT INTO feedback (order_id, customer_id, overall, quality, delivery, text, suggestions, response, responded_name, responded_at, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)', id, c.id, ov, qu, de, text, sug, resp, resp ? U.ananya.name : null, resp ? at(x.delivered + 3, 11) : null, at(x.delivered + 2, 14));
    }
  }
  return { made, issues };
}

function announce(made, U, { at }) {
  // Recent notifications, as the live system would have produced them.
  const N = (ids, when, n, read) => notify(ids, { ...n, at: when, read: read ? 1 : 0, silent: true });
  for (const o of made) {
    if (o.od > -9) N([U.ananya.id], at(o.od, 10, 15), { type: 'order_new', title: o.x.placed ? `${o.who} placed order ${o.id}` : `New order ${o.id}`, body: o.x.placed ? `${o.name}. Check the details, then send the specification for confirmation.` : `${o.who} ordered ${o.name}.`, link: `/orders/${o.id}` }, o.od < -3);
    if (o.employee_id && o.od > -15) N(o.employee_id, at(o.od, 10, 40), { type: 'order_assigned', title: `${o.id} was assigned to you`, body: `${o.name}, due ${sayDate(addDays(today(), o.dd))}.`, link: `/orders/${o.id}` }, true);
    // What the customer was told along the way.
    const told = (when, title, body, link = `/orders/${o.id}`, type = 'order_status') => N(o.customer_id, when, { type, title, body, link }, new Date(when) < new Date(at(-3)));
    const moved = `Your order for ${o.name} moved to a new stage.`;
    if (o.od > -45) told(at(o.od, 10, 15), `Order ${o.id} received`, `We have your order for ${o.name}. You can follow each stage here.`, undefined, 'order_new');
    if (o.spec && o.od > -30) {
      const link = `/specifications/${o.id}`;
      N(o.customer_id, o.spec.sent, { type: 'spec_request', title: 'Please check your specification', body: `${o.id}, ${o.name}. Confirm it or tell us what to change. We start building after you confirm.`, link }, o.spec.status !== 'pending');
      if (o.spec.status === 'confirmed' && o.od > -12) N(staffFor(o), o.spec.done, { type: 'spec_confirmed', title: `${o.who} confirmed ${o.id}`, body: `The specification of ${o.name} is correct. Check the components next.`, link: `/orders/${o.id}` }, true);
      if (o.spec.status === 'changes') N(staffFor(o), o.spec.done, { type: 'mismatch', title: `Specification mismatch on ${o.id}`, body: o.spec.items.map(([k, v]) => `${k} should be ${v}`).join('. '), link: `/orders/${o.id}` });
    }
    if (o.wrong) N(staffFor(o), o.wrong.when, { type: 'mismatch', title: `Component mismatch on ${o.id}`, body: `${o.wrong.name}: ordered ${o.wrong.model}, found ${o.wrong.found}. Production is on hold.`, link: `/orders/${o.id}` });
    if (o.od > -45 && o.stage >= 4) told(at(Math.min(o.od + 3, -1), 9, 40), `${o.id}: ${STAGES[3].label}`, moved);
    if (o.stage >= 8 && o.dd > -30) {
      const sent = o.x.dispatched ?? o.x.delivered - 1;
      const inv = get('SELECT id, due_date FROM invoices WHERE order_id = ?', o.id);
      told(at(sent, 15), `${o.id}: ${STAGES[7].label}`, moved);
      told(at(sent, 16), `Invoice ${inv.id} for ${o.id}`, `Payment is due by ${sayDate(inv.due_date)}.`, `/invoices/${inv.id}`);
    }
    if (!o.last || o.dd < -30) continue;
    const link = `/verification/${o.id}`;
    const { sent, decided, a } = o.last;
    N(o.customer_id, sent, { type: 'verify_request', title: 'Your product is ready for verification!', body: `${o.id}, ${o.name}. Please review the actual product before approval.`, link }, !!decided);
    if (decided) N(staffFor(o), decided, {
      approved: { type: 'verify_approved', title: `${o.who} approved ${o.id}`, body: `${o.name} is cleared for dispatch.`, link },
      rejected: { type: 'verify_rejected', title: `${o.who} rejected ${o.id}`, body: `${a.reason}: ${a.comment}`, link },
      modification: { type: 'verify_modify', title: `${o.who} asked for changes to ${o.id}`, body: a.comment, link },
    }[a.decision], new Date(decided) < new Date(at(-3)));
    if (o.stage === 9 && o.dd > -30) N(o.customer_id, at(o.x.delivered, 13), { type: 'order_done', title: `Order ${o.id} was delivered`, body: 'Tell us how it went. Your feedback goes straight to the team.', link: `/feedback?order=${o.id}` });
    if (o.x.fb && o.x.delivered > -30) N([U.ananya.id, o.employee_id], at(o.x.delivered + 2, 14), { type: 'feedback', title: `${o.who} rated ${o.id} ${o.x.fb[0]} out of 5`, body: o.x.fb[3], link: `/orders/${o.id}` }, !!o.x.fb[5]);
    if (o.stage === 9 && o.dd > -30) N([U.ananya.id], at(o.x.delivered, 13), { type: 'order_done', title: `${o.id} completed`, body: `${o.name} was delivered to ${o.who}.`, link: `/orders/${o.id}` }, true);
  }
}

export async function seed() {
  const kit = await toolkit(ORDERS, Object.keys(PRODUCTS).map(cover).filter(Boolean));
  const { at } = kit;

  db.transaction(() => {
    const U = {};
    for (const [key, [role, name, mail, pw, x]] of Object.entries(PEOPLE)) {
      const r = run('INSERT INTO users (role, name, email, password_hash, phone, company, address, gstin, title, department, permissions, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
        role, name, mail, hashPassword(pw), x.phone || '', x.company || '', x.address || '', x.gstin || '', x.title || '', x.department || '', JSON.stringify(x.permissions || {}), at(-190));
      U[key] = { id: Number(r.lastInsertRowid), name, role };
    }
    const C = {};
    for (const [key, [name, cat, brand, model, supplier, loc, cost, reorder]] of Object.entries(PARTS)) {
      C[key] = nextComponentId();
      run('INSERT INTO components (id, name, category, brand, model, supplier, location, unit_cost, reorder_level, on_hand, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,0,?,?)', C[key], name, cat, brand, model, supplier, loc, cost, reorder, at(-185), at(-185));
    }

    addCatalogue(C, kit);
    const { made, issues } = addOrders(ORDERS, U, C, kit);

    // Stock ledger: receipts sized so that every issue is covered and the closing balance is the one listed above.
    const ledger = [];
    for (const [part, def] of Object.entries(PARTS)) {
      const mine = issues.filter((i) => i.part === part).sort((a, b) => (a.when < b.when ? -1 : 1));
      const total = mine.reduce((n, i) => n + i.qty, 0) + def[8];
      const mid = at(-70, 9, 10), recent = at(-24, 9, 10);
      const upTo = (t) => mine.filter((i) => i.when < t).reduce((n, i) => n + i.qty, 0);
      const open = Math.min(total, Math.ceil((upTo(mid) * 1.15) / 10) * 10 || Math.ceil(total * 0.5));
      const second = Math.min(total - open, Math.max(0, Math.ceil(((upTo(recent) - open) * 1.2) / 10) * 10));
      ledger.push([part, 'in', open, 'Opening stock', null, 'Divya Menon', at(-185, 9)]);
      if (second) ledger.push([part, 'in', second, `Received from ${def[4]}`, null, 'Divya Menon', mid]);
      if (total - open - second) ledger.push([part, 'in', total - open - second, `Received from ${def[4]}`, null, 'Divya Menon', recent]);
      for (const i of mine) ledger.push([part, 'out', i.qty, 'Issued to production', i.id, i.who, i.when]);
    }
    ledger.sort((a, b) => (a[6] === b[6] ? (a[1] === 'in' ? -1 : 1) : a[6] < b[6] ? -1 : 1));
    for (const [part, type, qty, reason, oid, who, when] of ledger) if (qty > 0) move(C[part], type, qty, reason, who, oid, when);
    for (const id of Object.values(C)) allocate(id);

    const find = (cust, prod) => made.findLast((o) => o.customer_id === U[cust].id && o.name === PRODUCTS[prod][0]);
    const task = (who, o, title, due, done) => run('INSERT INTO tasks (order_id, employee_id, title, due_date, done, done_at, created_at) VALUES (?,?,?,?,?,?,?)', o?.id || null, U[who].id, title, addDays(today(), due), done ? 1 : 0, done ? at(-1, 15) : null, at(-3, 10));
    task('karthik', find('anumeha', 'lcd'), 'Source blue-backlight panels and swap the first batch', 1);
    task('karthik', find('anumeha', 'esp32'), 'Photograph the ESP32 boards, top and USB side', 0);
    task('karthik', find('hitesh', 'smart'), 'Pair 35 controllers with the Nandi app', 3);
    task('karthik', find('ganideep', 'plc'), 'Load program 3.2 and test every input', -1, true);
    task('meera', find('harshitha', 'bluepill'), 'Solder both header rows on all 200 boards', 2);
    task('meera', find('ganideep', 'digem'), 'Run the final inspection on 15 voltmeters', 1);
    task('farhan', find('harshitha', 'pico2'), 'Finish the last 66 boards', 0);
    task('farhan', find('anumeha', 'dhtred'), 'Solder the right-angle headers on the last 90 sensors', 2);
    task('farhan', find('haripriya', 'dht'), 'Check 20 sensors against the reference thermometer', -1, true);
    task('divya', find('ganideep', 'meter'), 'Set aside displays and transformers for 80 units', 1);
    task('divya', find('haripriya', 'gsm'), 'Chase Telelink for the SIM900 delivery', 0);
    task('divya', null, 'Count amber display stock in bay D2', 2);

    announce(made, U, kit);
    for (const o of all('SELECT * FROM orders WHERE consumed = 0')) flagShort(o);
    checkLevels(Object.values(C));
  })();

  console.log('Sample data loaded.');
}

/** Demo mode only: gives a new customer orders of their own at different stages. Stock levels stay as they are. */
export async function addSampleOrders(userId) {
  const people = all("SELECT id, name, role FROM users WHERE active = 1 AND role != 'customer' ORDER BY id");
  const admin = people.find((p) => p.role === 'admin');
  const staff = people.filter((p) => p.role === 'employee');
  if (!admin || !staff.length) return;
  const U = { me: get('SELECT id, name, role FROM users WHERE id = ?', userId), ananya: admin };
  for (const [key, [role, name]] of Object.entries(PEOPLE)) if (role === 'employee') U[key] = staff.find((p) => p.name === name) || staff[0];
  const C = {};
  for (const [key, def] of Object.entries(PARTS)) C[key] = get('SELECT id FROM components WHERE model = ?', def[3])?.id;
  const kit = await toolkit(STARTER);
  db.transaction(() => {
    const { made, issues } = addOrders(STARTER, U, C, kit);
    // Each issue is paired with a receipt at the same moment, so every later balance in the stock ledger stays correct.
    for (const i of issues) {
      const before = get('SELECT balance FROM stock_moves WHERE component_id = ? AND created_at <= ? ORDER BY created_at DESC, id DESC', C[i.part], i.when)?.balance ?? 0;
      const log = (type, balance, reason, order, who, when) => run('INSERT INTO stock_moves (component_id, type, quantity, balance, reason, order_id, actor_name, created_at) VALUES (?,?,?,?,?,?,?,?)', C[i.part], type, i.qty, balance, reason, order, who, when);
      log('in', before + i.qty, `Received from ${PARTS[i.part][4]}`, null, U.divya.name, i.when);
      log('out', before, 'Issued to production', i.id, i.who, i.when);
    }
    for (const id of new Set(Object.values(C).filter(Boolean))) allocate(id);
    announce(made, U, kit);
    notify(userId, { type: 'account', title: 'We added sample orders to your account', body: `This is a demo, so you have ${made.length} example orders to explore. Start with the one waiting for your approval.`, link: '/verification', silent: true });
  })();
}

if (process.argv[1]?.endsWith('seed.js')) {
  if (!process.argv.includes('--reset')) { console.log('Add --reset to erase all data and load the sample company again.'); process.exit(1); }
  const tables = all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").map((t) => t.name);
  db.pragma('foreign_keys = OFF');
  for (const t of tables) run(t === 'settings' ? "DELETE FROM settings WHERE key != 'secret'" : `DELETE FROM ${t}`);
  db.pragma('foreign_keys = ON');
  for (const f of fs.readdirSync(UPLOAD_DIR)) fs.rmSync(path.join(UPLOAD_DIR, f));
  await seed();
  db.close();
}
