require('dotenv').config();
const mongoose = require('mongoose');

async function connectDB() {
  const { MONGO_URI } = process.env;
  console.log('Conectando a MongoDB Atlas');

  if (!MONGO_URI) {
    throw new Error('Falta definir MONGO_URI en el archivo .env.');
  }

  await mongoose.connect(MONGO_URI, { dbName: 'Vitals' });
}

module.exports = { connectDB };