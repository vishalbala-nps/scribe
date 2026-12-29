package app.scribe.notes;

import app.scribe.account.User;
import app.scribe.folders.Folder;
import jakarta.persistence.CheckConstraint;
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
import jakarta.persistence.Version;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.Length;
import org.hibernate.annotations.DynamicUpdate;

// Writes only the columns that changed. A text that is saved can then never bring back
// an old star or folder, which are changed without loading the note.
@DynamicUpdate
@Entity
@Table(name = "notes",
		// The link to the folder uses the same column and may be empty. This makes sure
		// that the owner never is.
		check = @CheckConstraint(name = "notes_owner_required", constraint = "user_id is not null"),
		indexes = {
				@Index(name = "notes_user_updated", columnList = "user_id, updated_at, id"),
				@Index(name = "notes_folder", columnList = "folder_id")
		})
public class Note {

	@Id
	@Column(name = "id", length = 36, nullable = false)
	private UUID id;

	@Column(name = "user_id", length = 128, nullable = false, updatable = false)
	private String ownerId;

	/** Makes the database refuse an owner that does not exist. Never writes. */
	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "user_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "notes_user_fk"))
	private User owner;

	/** Null outside of any folder. */
	@Column(name = "folder_id", length = 36)
	private UUID folderId;

	/** Makes the database refuse a folder that belongs to someone else. Never writes. */
	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumns(value = {
			@JoinColumn(name = "folder_id", referencedColumnName = "id", insertable = false, updatable = false),
			@JoinColumn(name = "user_id", referencedColumnName = "user_id", insertable = false, updatable = false)
	}, foreignKey = @ForeignKey(name = "notes_folder_fk"))
	private Folder folder;

	// Title and text may be null, because Oracle stores "" as null.
	@Column(name = "title", length = 500)
	private String title;

	@Column(name = "content", length = Length.LONG32)
	private String content;

	@Column(name = "pinned", nullable = false)
	private boolean pinned;

	/**
	 * Hibernate counts this up when the title or the text changes. A client sends it back
	 * with its next text, so an old copy cannot overwrite a newer one.
	 */
	@Version
	@Column(name = "version", nullable = false)
	private Long version;

	@Column(name = "created_at", nullable = false, updatable = false)
	private Instant createdAt;

	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt;

	/** For Hibernate. */
	protected Note() {
	}

	public Note(String ownerId, UUID folderId, String title, String content, Instant now) {
		this.id = UUID.randomUUID();
		this.ownerId = ownerId;
		this.folderId = folderId;
		this.title = title;
		this.content = content;
		this.createdAt = now;
		this.updatedAt = now;
	}

	/** The time only changes if the title or the text really does. */
	void changeText(String title, String content, Instant now) {
		if (title.equals(getTitle()) && content.equals(getContent())) {
			return;
		}
		this.title = title;
		this.content = content;
		this.updatedAt = now;
	}

	public UUID getId() {
		return id;
	}

	public String getOwnerId() {
		return ownerId;
	}

	public UUID getFolderId() {
		return folderId;
	}

	public String getTitle() {
		return title == null ? "" : title;
	}

	public String getContent() {
		return content == null ? "" : content;
	}

	public boolean isPinned() {
		return pinned;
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
