const fs = require('fs/promises');
const path = require('path');
const { randomUUID } = require('crypto');

const root = path.resolve(__dirname, '../../../uploads/product-images');

const resolveKey = (key) => {
  if (!/^[\w-]+\.webp$/.test(key)) throw new Error('Invalid image storage key');
  return path.join(root, key);
};

const save = async (buffer) => {
  await fs.mkdir(root, { recursive: true });
  const key = `${randomUUID()}.webp`;
  await fs.writeFile(resolveKey(key), buffer, { flag: 'wx' });
  return key;
};

const remove = async (key) => {
  await fs.unlink(resolveKey(key));
};

module.exports = { save, remove, resolveKey };
