# AppSearch finds the generated converter of a document class, and those of everything inside it, by name and makes them
# with an empty constructor. Without this the release build of the app loses those constructors and the search of the
# phone is never updated. mobile/scripts/smoke-android.sh checks it in the release build.
-keep class androidx.appsearch.builtintypes.** { *; }
-keep class **.$$__AppSearch__* { *; }
