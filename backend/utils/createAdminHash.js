const bcrypt = require('bcryptjs');

async function run() {
  const password = process.argv[2];
  if (!password || password.length < 8) {
    console.error('Usage: node utils/createAdminHash.js "<StrongPasswordMin8Chars>"');
    process.exit(1);
  }
  const salt = await bcrypt.genSalt(12);
  const hash = await bcrypt.hash(password, salt);
  console.log('Generated bcryptjs hash for ADMIN_PASSWORD_HASH:');
  console.log(hash);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
