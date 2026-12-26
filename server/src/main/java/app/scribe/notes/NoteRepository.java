package app.scribe.notes;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Slice;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;

/**
 * Every method asks for the user, so it can never reach somebody else's notes.
 * Spring writes the query for a name like "findByIdAndOwnerId": the ID of the note and
 * the ID of its owner.
 */
public interface NoteRepository extends Repository<Note, UUID> {

	Note save(Note note);

	Optional<Note> findByIdAndOwnerId(UUID id, UUID ownerId);

	Optional<FullNote> findFullNoteByIdAndOwnerId(UUID id, UUID ownerId);

	/**
	 * Reads only the start of each text. A filter that is null is ignored.
	 * The "cast" is needed because some databases, like H2, keep long texts in a type of
	 * their own, and Hibernate only cuts normal text.
	 */
	@Query("""
			select new app.scribe.notes.NoteSummary(n.id, n.title,
				substring(cast(n.content as String), 1, 200), n.folderId, n.pinned, n.createdAt, n.updatedAt)
			from Note n
			where n.owner.id = :userId
				and (:folderId is null or n.folderId = :folderId)
				and (:pinned is null or n.pinned = :pinned)
			order by n.updatedAt desc, n.id desc
			""")
	Slice<NoteSummary> page(UUID userId, UUID folderId, Boolean pinned, Pageable page);

	/** Gives the number of deleted notes: 1, or 0 if this user has no such note. */
	@Modifying
	@Query("delete from Note n where n.id = :id and n.owner.id = :userId")
	int delete(UUID id, UUID userId);

	@Modifying
	@Query("delete from Note n where n.owner.id = :userId")
	void deleteAllOf(UUID userId);
}
