package app.scribe.account;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "users",
		uniqueConstraints = @UniqueConstraint(name = "users_auth_id_uq", columnNames = "auth_id"))
public class User {

	@Id
	@Column(name = "id", length = 36, nullable = false)
	private UUID id;

	/** The ID this person has at the sign-in service. */
	@Column(name = "auth_id", length = 128, nullable = false)
	private String authId;

	@Column(name = "created_at", nullable = false, updatable = false)
	private Instant createdAt;

	/** For Hibernate. */
	protected User() {
	}

	public User(String authId, Instant now) {
		this.id = UUID.randomUUID();
		this.authId = authId;
		this.createdAt = now;
	}

	public UUID getId() {
		return id;
	}

	public String getAuthId() {
		return authId;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}
}
