package app.scribe.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scribe.ApiTest;
import com.google.firebase.ErrorCode;
import com.google.firebase.auth.AuthErrorCode;
import com.google.firebase.auth.FirebaseAuthException;
import com.google.firebase.auth.UserRecord;
import java.time.Instant;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.http.HttpMethod;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.ResultActions;

/** After "sign out on all devices", no token from before works any more. */
class SignOutEverywhereTest extends ApiTest {

	private static final String ADDRESS = "/api/v1/account/sign-out-everywhere";
	private static final Instant MORNING = Instant.parse("2026-06-15T09:30:00Z");
	private static final Instant SIGN_OUT = Instant.parse("2026-06-15T10:05:00Z");

	@MockitoSpyBean
	private UserRepository users;

	/** What Firebase answers after it has cancelled the sign-ins of this person. */
	private void firebaseCancelsAt(User person, Instant time) throws Exception {
		doNothing().when(firebase).revokeRefreshTokens(person.getId());
		UserRecord record = mock(UserRecord.class);
		when(record.getTokensValidAfterTimestamp()).thenReturn(time.toEpochMilli());
		doReturn(record).when(firebase).getUser(person.getId());
	}

	private ResultActions signOut(String token) throws Exception {
		return ask(token, HttpMethod.POST, ADDRESS, null);
	}

	private ResultActions me(String token) throws Exception {
		return ask(token, HttpMethod.GET, "/api/v1/me", null);
	}

	private Instant savedTime(User person) {
		return users.findById(person.getId()).orElseThrow().getSignedOutAt();
	}

	@Test
	void tokensFromBeforeAreRefusedAndANewSignInWorks() throws Exception {
		User anna = newUser();
		String phone = token(anna.getId(), MORNING);
		String laptop = token(anna.getId(), SIGN_OUT.minusSeconds(1));
		firebaseCancelsAt(anna, SIGN_OUT);
		me(phone).andExpect(status().isOk());

		signOut(laptop).andExpect(status().isNoContent()).andExpect(content().string(""));

		// Both devices, also the one that asked for it.
		for (String token : new String[] {phone, laptop}) {
			for (String address : new String[] {"/me", "/notes", "/folders", "/export"}) {
				ask(token, HttpMethod.GET, "/api/v1" + address, null)
						.andExpect(status().isUnauthorized())
						.andExpect(jsonPath("$.code").value("unauthorized"));
			}
		}
		me(token(anna.getId(), SIGN_OUT)).andExpect(status().isOk());
		me(token(anna.getId(), SIGN_OUT.plusSeconds(1))).andExpect(status().isOk());
	}

	/** Firebase's browser library renews a token, but the time of the sign-in stays. */
	@Test
	void renewingTheTokenOfAnOldSignInDoesNotHelp() throws Exception {
		User anna = newUser();
		firebaseCancelsAt(anna, SIGN_OUT);
		signOut(token(anna.getId(), MORNING)).andExpect(status().isNoContent());

		var renewed = Map.<String, Object>of("email_verified", true,
				"auth_time", MORNING.getEpochSecond(),
				"iat", SIGN_OUT.plusSeconds(600).getEpochSecond());

		me(token(anna.getId(), renewed)).andExpect(status().isUnauthorized());
	}

	@Test
	void otherPeopleStaySignedIn() throws Exception {
		User anna = newUser();
		User ben = newUser();
		String bensToken = token(ben.getId(), MORNING);
		firebaseCancelsAt(anna, SIGN_OUT);

		signOut(token(anna.getId(), MORNING)).andExpect(status().isNoContent());

		me(bensToken).andExpect(status().isOk());
		assertThat(savedTime(ben)).isNull();
		verify(firebase, never()).revokeRefreshTokens(ben.getId());
	}

	/** Also shows that nothing in the request can choose the person or the time. */
	@Test
	void theTimeComesFromFirebaseAfterItHasCancelledTheSignIns() throws Exception {
		User anna = newUser();
		User ben = newUser();
		firebaseCancelsAt(anna, SIGN_OUT);

		ask(token(anna.getId(), MORNING), HttpMethod.POST, ADDRESS + "?id=" + ben.getId(),
				"{\"id\":\"" + ben.getId() + "\",\"signedOutAt\":\"2020-01-01T00:00:00Z\"}")
				.andExpect(status().isNoContent());

		assertThat(savedTime(anna)).isEqualTo(SIGN_OUT);
		assertThat(savedTime(ben)).isNull();
		var order = inOrder(firebase);
		order.verify(firebase).revokeRefreshTokens(anna.getId());
		order.verify(firebase).getUser(anna.getId());
	}

	/** Two requests can overlap, and the slower one can bring the earlier time. */
	@Test
	void theSavedTimeNeverMovesBack() throws Exception {
		User anna = newUser();
		firebaseCancelsAt(anna, SIGN_OUT);
		signOut(token(anna.getId(), MORNING)).andExpect(status().isNoContent());

		firebaseCancelsAt(anna, SIGN_OUT.minusSeconds(60));
		signOut(token(anna.getId(), SIGN_OUT)).andExpect(status().isNoContent());
		assertThat(savedTime(anna)).isEqualTo(SIGN_OUT);

		firebaseCancelsAt(anna, SIGN_OUT.plusSeconds(60));
		signOut(token(anna.getId(), SIGN_OUT)).andExpect(status().isNoContent());
		assertThat(savedTime(anna)).isEqualTo(SIGN_OUT.plusSeconds(60));
	}

	@Test
	void ifFirebaseFailsNothingIsSaved(CapturedOutput output) throws Exception {
		User anna = newUser();
		String token = token(anna.getId(), MORNING);
		doThrow(new FirebaseAuthException(ErrorCode.UNAVAILABLE, "secret", null, null, null))
				.when(firebase).revokeRefreshTokens(anna.getId());

		signOut(token).andExpect(status().isInternalServerError())
				.andExpect(jsonPath("$.code").value("internal_error"));

		assertThat(savedTime(anna)).isNull();
		me(token).andExpect(status().isOk());
		assertThat(output).doesNotContain("secret", token);
	}

	@Test
	void ifTheDatabaseFailsTryingAgainWorks() throws Exception {
		User anna = newUser();
		String token = token(anna.getId(), MORNING);
		firebaseCancelsAt(anna, SIGN_OUT);
		doThrow(new DataAccessResourceFailureException("secret")).when(users).saveSignOut(any(), any());
		signOut(token).andExpect(status().isInternalServerError());

		reset(users); // It works again.
		signOut(token).andExpect(status().isNoContent());

		me(token).andExpect(status().isUnauthorized());
	}

	@Test
	void whoeverIsGoneAtFirebaseIsSignedOut() throws Exception {
		User anna = newUser();
		doThrow(new FirebaseAuthException(ErrorCode.NOT_FOUND, "secret", null, null, AuthErrorCode.USER_NOT_FOUND))
				.when(firebase).revokeRefreshTokens(anna.getId());

		signOut(token(anna.getId(), MORNING)).andExpect(status().isUnauthorized());
	}
}
