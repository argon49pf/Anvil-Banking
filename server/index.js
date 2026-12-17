require("dotenv").config();

const app = require("./app");
const { initializeTables } = require("./schema");

const port = process.env.PORT || 3000;

initializeTables()
  .catch((error) => console.error("Could not initialize database tables:", error.message))
  .finally(() => {
    app.listen(port, () => {
      console.log(`Server running at http://localhost:${port}`);
    });
  });
