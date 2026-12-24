# ChipKart: Smart Order Management System

Smart Orders. Accurate Products. Seamless Production.

An order system for electronics manufacturers. It stops similar orders from being mixed up. The customer confirms the specification before anything is built, the team checks every component against the order, and before anything ships the customer sees photographs of the actual product next to what they ordered, and decides.

## Run it

Needs Node 20 or newer.

```
npm install
npm start          # builds, then serves on http://localhost:3000
npm test           # API tests, on a throwaway database
npm run seed       # wipes everything and reloads the sample data (stop the server first)
```

## Logo and stickers

The ChipKart logo (`src/assets/chipkart.svg`) and the section stickers (`src/components/Stickers.jsx`) are drawn in code. When the pointer comes near the logo, the cart does a wheelie, the chip somersaults and the letters follow the pointer; the two portal names on the opening page have the same letter effect. Every page passes a sticker name and a live badge to `PageHead`. All of this stands still for visitors who ask their system for reduced motion.

## Two gateways

The site opens on a page with two entrances and nothing else: Admin / Employee Portal on top, Customer Portal below. A loading screen with the logo and a turning ring shows for 1.5 seconds each time the site is opened, and for 1 second when someone enters a portal, logs in or logs out (`index.html`, `src/lib/splash.js`). An account works only through its own.

- **Admin / Employee Portal** (`/staff`): create orders with a generated ID, add components and specifications, track stock, check components against the order, manage production and delivery, receive mismatch alerts, keep the product catalogue (admin).
- **Customer Portal** (`/customer`): register, place orders from the catalogue or describe a product, view and track orders, confirm the specification or ask for corrections, approve or refuse the finished product, receive notifications.

## Sample accounts

| Role | Email | Password |
| --- | --- | --- |
| Admin | admin@soms.demo | Admin@2026 |
| Employee | employee@soms.demo | Employee@2026 |
| Customer, Hitesh | customer@soms.demo | Customer@2026 |
| Customer, Anumeha | anumeha@soms.demo | Customer@2026 |
| Customer, Ganideep | ganideep@soms.demo | Customer@2026 |
| Customer, Haripriya | haripriya@soms.demo | Customer@2026 |
| Customer, Harshitha | harshitha@soms.demo | Customer@2026 |

Other sample staff: `meera@`, `farhan@` and `divya@soms.demo`, with the employee password.

In demo mode, a customer who registers gets six sample orders of their own, so that no page is empty. With `SOMS_DEMO=0` a new account starts empty.

## Try the main flow

1. Sign in as Hitesh and open **Product Verification**. CK-2026-0024 is waiting for a decision. Its first upload showed the wrong board and was rejected.
2. Sign in as the employee and open **Product Upload**. CK-2026-0030 has passed inspection and is ready to photograph.
3. Sign in as the admin and open CK-2026-0037 to see an order held back by missing components.
4. Sign in as Haripriya, place an order, then send its specification as the admin and confirm it as Haripriya. CK-2026-0047 is already waiting for her.
5. As the admin, open **Mismatch Alerts**. CK-2026-0044 has a specification the customer corrected. CK-2026-0038 has a wrong component on the shelf.

## Rules the server enforces

- Only the customer who placed an order can approve or reject it. No code compares the ordered and actual values.
- An order cannot reach Approved for Dispatch, Dispatched or Delivered without that approval. There is no setting to turn this off.
- Only the customer can confirm a specification. The order cannot reach Stock Verification without it, and changing an ordered value afterwards asks for a new confirmation.
- Customers cannot set the price, priority or components of their orders. A product changed from its catalogue version has no price until an admin sets one.
- Production starts only when every component is reserved and has been checked by a person. Inspection starts at 100% progress. Uploads open after inspection passes.
- Specifications are locked while the customer compares, and after approval.
- Moving an order back for rework cancels its approval.
- Order numbers are never reused, even after a deletion.
- Customers can read only their own orders, photographs and invoices.

## Settings

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | 3000 | Port to listen on |
| `SOMS_DATA_DIR` | `./data` | Database and photographs. Back this folder up. |
| `SOMS_TZ` | Asia/Kolkata | Time zone for due dates and reminders |
| `SOMS_DEMO` | on | Set to `0` for real use: no sample data, no demo sign-in buttons, no on-screen reset links |

With `SOMS_DEMO=0` and an empty database there are no accounts yet. Create the first admin with:

```
SOMS_DEMO=0 node server/create-admin.js "Full Name" you@company.com
```

## Not included

- **Email.** Notifications appear in the app only. Without email, a forgotten password is reset by an admin, who sees the temporary password. Each customer reset is recorded in the history of their open orders, and the customer is notified. Connect a mail service in `server/people.js` (`/forgot`) before real use.
- **Online payment.** Invoices are marked as paid by an admin.

## Hosting

ChipKart keeps its database and photographs on disk, so it needs a server with a permanent disk. Serverless hosts such as Vercel do not keep files between requests.

Sample product photographs are from Wikimedia Commons. Credits are on the sign-in pages and in `server/seed-images/credits.json`.

The two photographs on the opening page are from Pexels, free to use without credit: [an engineer soldering](https://www.pexels.com/photo/mechanical-engineer-soldering-in-workshop-3912981/) by ThisIsEngineering and [a customer with her parcels](https://www.pexels.com/photo/smiling-woman-with-shopping-bag-and-packed-goods-6347543/) by Liza Summer.
