package app.scribe.security;

import java.util.Base64;
import java.util.List;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.web.servlet.HandlerExceptionResolver;

/** Which requests need a sign-in, and how our own tokens are signed and checked. */
@Configuration
@EnableWebSecurity
public class SecurityConfig {

	/** Stands in each of our tokens, and says who made it. */
	public static final String ISSUER = "scribe";

	@Bean
	public SecurityFilterChain securityFilterChain(HttpSecurity http,
			@Qualifier("handlerExceptionResolver") HandlerExceptionResolver errors) throws Exception {
		http
				// Uses corsConfigurationSource, before a sign-in is asked for.
				.cors(Customizer.withDefaults())
				// Each request brings its own token. There are no cookies, so the
				// protection for cookies (CSRF) is not needed.
				.csrf(csrf -> csrf.disable())
				.sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
				.authorizeHttpRequests(auth -> auth
						.requestMatchers("/actuator/health").permitAll()
						.requestMatchers(HttpMethod.POST, "/api/v1/auth/exchange").permitAll()
						// Swagger UI. These addresses only exist if it is switched on.
						.requestMatchers("/swagger-ui.html", "/swagger-ui/**", "/v3/api-docs/**").permitAll()
						.anyRequest().authenticated())
				// Spring reads "Authorization: Bearer ..." and checks it with jwtDecoder.
				.oauth2ResourceServer(server -> server
						.jwt(jwt -> jwt.jwtAuthenticationConverter(SecurityConfig::signedInUser))
						// ApiErrors writes the answer, as for every other error.
						.authenticationEntryPoint((request, response, error) ->
								errors.resolveException(request, response, null, error)));
		return http.build();
	}

	/** The first value is what controllers get from "@AuthenticationPrincipal". */
	private static UsernamePasswordAuthenticationToken signedInUser(Jwt token) {
		return new UsernamePasswordAuthenticationToken(token.getSubject(), null, List.of());
	}

	/** Which websites a browser lets call the API. Programs such as curl ignore this. */
	@Bean
	public UrlBasedCorsConfigurationSource corsConfigurationSource(
			@Value("${scribe.allowed-origins}") List<String> websites) {
		CorsConfiguration rules = new CorsConfiguration();
		rules.setAllowedOrigins(websites);
		rules.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE"));
		rules.setAllowedHeaders(List.of("Authorization", "Content-Type"));
		UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
		source.registerCorsConfiguration("/**", rules);
		return source;
	}

	/** Whoever has this key can sign in as anybody. */
	@Bean
	public SecretKey tokenKey(@Value("${scribe.jwt.key}") String key) {
		byte[] bytes = Base64.getDecoder().decode(key);
		if (bytes.length < 32) {
			throw new IllegalStateException(
					"SCRIBE_JWT_KEY is missing or too short. Create one with: openssl rand -base64 32");
		}
		return new SecretKeySpec(bytes, "HmacSHA256");
	}

	@Bean
	public JwtEncoder jwtEncoder(SecretKey tokenKey) {
		return NimbusJwtEncoder.withSecretKey(tokenKey).build();
	}

	/** Checks the signature, the expiry time and the issuer. */
	@Bean
	public JwtDecoder jwtDecoder(SecretKey tokenKey) {
		NimbusJwtDecoder decoder = NimbusJwtDecoder.withSecretKey(tokenKey).macAlgorithm(MacAlgorithm.HS256).build();
		decoder.setJwtValidator(JwtValidators.createDefaultWithIssuer(ISSUER));
		return decoder;
	}
}
