package app.scribe.folders;

import app.scribe.account.User;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.ForeignKey;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.JoinColumns;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import jakarta.persistence.Version;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "folders",
		// Lets a link ask for a folder together with its owner.
		uniqueConstraints = @UniqueConstraint(name = "folders_id_user_uq", columnNames = {"id", "user_id"}),
		indexes = {
				@Index(name = "folders_user", columnList = "user_id"),
				@Index(name = "folders_parent", columnList = "parent_id")
		})
public class Folder {

	@Id
	@Column(name = "id", length = 36, nullable = false)
	private UUID id;

	@Column(name = "user_id", length = 128, nullable = false, updatable = false)
	private String ownerId;

	/** Makes the database refuse an owner that does not exist. Never writes. */
	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "user_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "folders_user_fk"))
	private User owner;

	/** Null at the top level. */
	@Column(name = "parent_id", length = 36)
	private UUID parentId;

	/** Makes the database refuse a parent that belongs to someone else. Never writes. */
	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumns(value = {
			@JoinColumn(name = "parent_id", referencedColumnName = "id", insertable = false, updatable = false),
			@JoinColumn(name = "user_id", referencedColumnName = "user_id", insertable = false, updatable = false)
	}, foreignKey = @ForeignKey(name = "folders_parent_fk"))
	private Folder parent;

	@Column(name = "name", length = 255, nullable = false)
	private String name;

	/** Hibernate counts this up, so an old copy cannot overwrite a newer one. */
	@Version
	@Column(name = "version", nullable = false)
	private Long version;

	@Column(name = "created_at", nullable = false, updatable = false)
	private Instant createdAt;

	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt;

	/** For Hibernate. */
	protected Folder() {
	}

	public Folder(String ownerId, UUID parentId, String name, Instant now) {
		this.id = UUID.randomUUID();
		this.ownerId = ownerId;
		this.parentId = parentId;
		this.name = name;
		this.createdAt = now;
		this.updatedAt = now;
	}

	void rename(String name, Instant now) {
		this.name = name;
		this.updatedAt = now;
	}

	void setParentId(UUID parentId) {
		this.parentId = parentId;
	}

	public UUID getId() {
		return id;
	}

	public String getOwnerId() {
		return ownerId;
	}

	public UUID getParentId() {
		return parentId;
	}

	public String getName() {
		return name;
	}

	public Long getVersion() {
		return version;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}

	public Instant getUpdatedAt() {
		return updatedAt;
	}
}
