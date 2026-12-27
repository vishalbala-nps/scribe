package app.scribe.security;

import app.scribe.account.SignIn;
import java.util.List;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.web.servlet.HandlerExceptionResolver;

/** Which requests need a sign-in, and which websites may send them. */
@Configuration
@EnableWebSecurity
public class SecurityConfig {

	@Bean
	public SecurityFilterChain securityFilterChain(HttpSecurity http, SignIn signIn,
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
						// Swagger UI. These addresses only exist if it is switched on.
						.requestMatchers("/swagger-ui.html", "/swagger-ui/**", "/v3/api-docs/**").permitAll()
						.anyRequest().authenticated())
				// Finds out who is asking. The second value only sets the place in
				// the row of filters: after CORS, and before the rules above apply.
				.addFilterBefore(new FirebaseTokenFilter(signIn, errors), UsernamePasswordAuthenticationFilter.class)
				// No token. ApiErrors writes the answer, as for every other error.
				.exceptionHandling(handling -> handling.authenticationEntryPoint((request, response, error) ->
						errors.resolveException(request, response, null, error)));
		return http.build();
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
}
