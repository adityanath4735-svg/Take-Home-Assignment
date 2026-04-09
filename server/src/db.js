import mongoose from "mongoose";

export async function connectMongo(mongoUrl) {
  mongoose.set("strictQuery", true);
  await mongoose.connect(mongoUrl, {
    autoIndex: true,
  });
  return mongoose.connection;
}

