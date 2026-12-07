const assert = require("assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { adoptBundledWhisperModels, WHISPER_MODEL_FILES } = require("../electron/bundled-whisper.cjs");

function writeModel(folder, content, files = WHISPER_MODEL_FILES) {
  fs.mkdirSync(folder, { recursive: true });
  for (const file of files) fs.writeFileSync(path.join(folder, file), `${content}:${file}`);
}

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "localflow-bundled-whisper-"));
  const bundled = path.join(dir, "app", "models", "whisper");
  const user = path.join(dir, "user", "models", "whisper");
  try {
    writeModel(path.join(bundled, "large-v3"), "bundled");
    await adoptBundledWhisperModels(bundled, user, ["large-v3"]);
    for (const file of WHISPER_MODEL_FILES) {
      assert.equal(fs.readFileSync(path.join(user, "large-v3", file), "utf8"), `bundled:${file}`);
    }
    assert.deepEqual(fs.readdirSync(user), ["large-v3"], "no staging folder is left behind");

    // A complete model the user already has stays untouched.
    writeModel(path.join(user, "large-v3"), "downloaded");
    await adoptBundledWhisperModels(bundled, user, ["large-v3"]);
    assert.equal(fs.readFileSync(path.join(user, "large-v3", "model.bin"), "utf8"), "downloaded:model.bin");

    // An interrupted download is replaced by the complete bundled copy.
    fs.rmSync(path.join(user, "large-v3"), { recursive: true });
    writeModel(path.join(user, "large-v3"), "partial", ["model.bin", "config.json"]);
    await adoptBundledWhisperModels(bundled, user, ["large-v3"]);
    assert.equal(fs.readFileSync(path.join(user, "large-v3", "model.bin"), "utf8"), "bundled:model.bin");
    assert(fs.existsSync(path.join(user, "large-v3", "vocabulary.json")));

    // Update builds ship no model, so there is nothing to adopt.
    const empty = path.join(dir, "update", "models", "whisper");
    const fresh = path.join(dir, "fresh", "models", "whisper");
    await adoptBundledWhisperModels(empty, fresh, ["large-v3"]);
    assert(!fs.existsSync(fresh));

    // A failed copy leaves neither a staging folder nor a partial model.
    fs.rmSync(user, { recursive: true });
    fs.rmSync(path.join(bundled, "large-v3", "vocabulary.json"));
    fs.mkdirSync(path.join(bundled, "large-v3", "vocabulary.json"));
    await assert.rejects(adoptBundledWhisperModels(bundled, user, ["large-v3"]));
    assert.deepEqual(fs.readdirSync(user), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log("BUNDLED_WHISPER_ADOPTION_OK");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
