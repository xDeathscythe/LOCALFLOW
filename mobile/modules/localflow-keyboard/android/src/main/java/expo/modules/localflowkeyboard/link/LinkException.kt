package expo.modules.localflowkeyboard.link

import java.io.IOException

internal sealed class LinkException(message: String, cause: Throwable? = null) : IOException(message, cause)

/** No endpoint answered as the paired computer. Sending again later can work. */
internal class Unreachable(cause: Throwable? = null) : LinkException("The computer did not answer", cause)

/** The computer no longer knows this phone. */
internal class Unpaired : LinkException("This phone is no longer paired")

/** The computer answered and said no; the message is its own sentence. */
internal class Refused(message: String, val code: String) : LinkException(message)
