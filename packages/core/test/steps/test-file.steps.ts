import { Before } from "@cucumber/cucumber";

Before(({ pickle }) => {
  process.env.RECOGNIZER_TEST_FILE = pickle.uri;
});
