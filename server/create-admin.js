// Creates an admin account from the command line, for the first sign-in on an empty database.
import { db, get, now, run } from './db.js';
import { hashPassword, tempPassword } from './auth.js';
import { email, str } from './validate.js';

try {
  const name = str(process.argv[2], 'Full name', { max: 120 });
  const mail = email(process.argv[3]);
  if (get('SELECT 1 AS x FROM users WHERE email = ?', mail)) throw new Error('An account with this email already exists.');
  const password = tempPassword();
  run("INSERT INTO users (role, name, email, password_hash, created_at) VALUES ('admin',?,?,?,?)", name, mail, hashPassword(password), now());
  console.log(`Admin created. Sign in as ${mail} with ${password}, then change the password in Settings.`);
} catch (e) {
  console.error(e.message, '\nUsage: node server/create-admin.js "Full Name" you@company.com');
  process.exitCode = 1;
} finally {
  db.close();
}
