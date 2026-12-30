const mongoose = require('mongoose');

const counterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 }
});

const Counter = mongoose.models.Counter || mongoose.model('Counter', counterSchema);

async function nextSequence(key, session = null) {
  const options = { new: true, upsert: true };
  if (session) options.session = session;
  const doc = await Counter.findOneAndUpdate(
    { _id: key },
    { $inc: { seq: 1 } },
    options
  );
  return doc.seq;
}

async function generateCode(key, prefix, pad = 4, session = null) {
  const seq = await nextSequence(key, session);
  return `${prefix}${String(seq).padStart(pad, '0')}`;
}

module.exports = {
  Counter,
  nextSequence,
  generateCode
};
