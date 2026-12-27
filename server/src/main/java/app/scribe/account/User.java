package app.scribe.account;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "users")
public class User {

	/** The ID this person has at Firebase. */
	@Id
	@Column(name = "id", length = 128, nullable = false)
	private String id;

	@Column(name = "created_at", nullable = false, updatable = false)
	private Instant createdAt;

	/** The last "sign out on all devices". Empty if there was none. Older sign-ins are refused. */
	@Column(name = "signed_out_at")
	private Instant signedOutAt;

	/** For Hibernate. */
	protected User() {
	}

	public User(String id, Instant now) {
		this.id = id;
		this.createdAt = now;
	}

	public String getId() {
		return id;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}

	public Instant getSignedOutAt() {
		return signedOutAt;
	}
}
