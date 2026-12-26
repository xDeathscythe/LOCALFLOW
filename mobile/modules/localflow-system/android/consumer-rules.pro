# AppSearch finds the generated converter of a document class by its name and makes it with an empty constructor.
# Without this the release build of the app loses that constructor and the search of the phone is never updated.
-keep class androidx.appsearch.builtintypes.$$__AppSearch__* { <init>(); *; }
-keep @androidx.appsearch.annotation.Document class androidx.appsearch.builtintypes.** { *; }
