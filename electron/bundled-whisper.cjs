const fs = require("fs");
const path = require("path");

const WHISPER_MODEL_FILES = ["config.json", "model.bin", "preprocessor_config.json", "tokenizer.json", "vocabulary.json"];
const complete = (folder) => WHISPER_MODEL_FILES.every((file) => fs.existsSync(path.join(folder, file)));

// Copies weights shipped inside the app into the user's model folder, so they survive
// replacing the app with a model-less update. On APFS the copy is a clone that uses no extra space.
async function adoptBundledWhisperModels(sourceRoot, targetRoot, models) {
  for (const model of models) {
    const source = path.join(sourceRoot, model);
    const target = path.join(targetRoot, model);
    if (!complete(source) || complete(target)) continue;
    const staging = `${target}.adopting`;
    await fs.promises.rm(staging, { recursive: true, force: true });
    await fs.promises.mkdir(staging, { recursive: true });
    try {
      for (const file of WHISPER_MODEL_FILES) {
        await fs.promises.copyFile(path.join(source, file), path.join(staging, file), fs.constants.COPYFILE_FICLONE);
      }
      await fs.promises.rm(target, { recursive: true, force: true });
      await fs.promises.rename(staging, target);
    } catch (error) {
      await fs.promises.rm(staging, { recursive: true, force: true });
      throw error;
    }
  }
}

module.exports = { adoptBundledWhisperModels, WHISPER_MODEL_FILES };
