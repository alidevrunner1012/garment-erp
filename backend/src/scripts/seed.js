require('./seedDemo').seedDemo()
  .catch((error) => {
    console.error(`Demo seed failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => require('mongoose').disconnect());
