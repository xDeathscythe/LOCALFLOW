package expo.modules.localflowkeyboard

import java.io.File

/** The LocalFlow checkout these tests run in, wherever Gradle was started. */
internal val repository: File = generateSequence(File("").absoluteFile) { it.parentFile }.first { File(it, "docs/link-protocol.md").exists() }
