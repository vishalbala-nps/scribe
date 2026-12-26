package app.scribe.security;

import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseAuthException;
import com.google.firebase.auth.FirebaseToken;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Collections;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Runs before the controllers. Reads the token of a request, lets Firebase check
 * it, and tells Spring who is asking.
 */
@Component
public class FirebaseAuthenticationFilter extends OncePerRequestFilter {

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
			throws ServletException, IOException {
		String authHeader = request.getHeader("Authorization");
		if (authHeader == null || !authHeader.startsWith("Bearer ")) {
			// Nobody is signed in. SecurityConfig decides whether that is allowed.
			filterChain.doFilter(request, response);
			return;
		}

		String token = authHeader.substring(7);
		try {
			FirebaseToken decodedToken = FirebaseAuth.getInstance().verifyIdToken(token);
			// The first value is what controllers get from "@AuthenticationPrincipal".
			var authentication = new UsernamePasswordAuthenticationToken(
					decodedToken.getUid(), null, Collections.emptyList());
			SecurityContextHolder.getContext().setAuthentication(authentication);
		}
		catch (FirebaseAuthException error) {
			SecurityContextHolder.clearContext();
			response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
			return;
		}
		filterChain.doFilter(request, response);
	}
}
