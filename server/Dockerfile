# Builds the API and the image that runs it. Contains no secrets: every setting
# comes from an environment variable when the container starts.
# Vercel builds it for every push to the branch api-production.

# Stage 1: turn the code into one jar. Nothing of this stage is in the final image,
# apart from the jar.
FROM eclipse-temurin:17-jdk AS build
WORKDIR /build
COPY .mvn .mvn
COPY mvnw pom.xml ./
COPY src/main src/main
# Without the tests, because they need a database. GitHub runs them for every push.
RUN ./mvnw --batch-mode --no-transfer-progress -Dmaven.test.skip=true package

# Stage 2: only Java and the program.
FROM eclipse-temurin:17-jre
WORKDIR /app
# SCRIBE_DB_URL names this file as db/remote-ca.crt, seen from /app.
COPY db/remote-ca.crt db/remote-ca.crt
COPY --from=build /build/target/scribe-server-*.jar app.jar

# The port Spring Boot listens on. The host has to know it: PORT=8080 on Vercel.
EXPOSE 8080

# The two options make Java start faster and need less memory. In return, it optimises
# the running code less.
# Written as a list, so that Java itself gets the signal to stop, and not a shell.
ENTRYPOINT ["java", "-XX:TieredStopAtLevel=1", "-XX:+UseSerialGC", "-jar", "app.jar"]
