package app.scribe.notes;

import java.util.List;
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

	/** Reads only the start of the text. The "cast" is explained at "page". */
	String SUMMARY = """
			select new app.scribe.notes.NoteSummary(n.id, n.title, substring(cast(n.content as String), 1, 200),
				n.folderId, n.pinned, n.version, n.createdAt, n.updatedAt)
			from Note n
			""";

	Note save(Note note);

	Optional<Note> findByIdAndOwnerId(UUID id, String ownerId);

	/** Hibernate first writes what was changed in this transaction, so it is always up to date. */
	@Query(SUMMARY + "where n.id = :id and n.ownerId = :userId")
	Optional<NoteSummary> summary(UUID id, String userId);

	/** Leaves the version alone, because no text changes. */
	@Modifying
	@Query("update Note n set n.pinned = :pinned where n.id = :id and n.ownerId = :userId")
	void star(UUID id, String userId, boolean pinned);

	/** The same for the folder. Null takes the note out of its folder. */
	@Modifying
	@Query("update Note n set n.folderId = :folderId where n.id = :id and n.ownerId = :userId")
	void move(UUID id, String userId, UUID folderId);

	/**
	 * A filter that is null is ignored.
	 * "inRoot" gives only the notes in no folder.
	 * "pattern" is a search text between two "%", which stand for any text. A "!" in it
	 * means that the next character is meant literally.
	 * Each "cast" tells the database that something is normal text. Some databases keep
	 * long texts in a type of their own. And PostgreSQL cannot see the type of a "pattern"
	 * that is null, so it would refuse the whole query.
	 */
	@Query(SUMMARY + """
			where n.ownerId = :userId
				and (:folderId is null or n.folderId = :folderId)
				and (:inRoot = false or n.folderId is null)
				and (:pinned is null or n.pinned = :pinned)
				and (:pattern is null
					or lower(n.title) like lower(cast(:pattern as String)) escape '!'
					or lower(cast(n.content as String)) like lower(cast(:pattern as String)) escape '!')
			order by n.updatedAt desc, n.id desc
			""")
	Slice<NoteSummary> page(String userId, UUID folderId, boolean inRoot, Boolean pinned, String pattern,
			Pageable page);

	/** All notes without their texts, the oldest first. */
	@Query("""
			select new app.scribe.notes.NoteTitle(n.id, n.title, n.folderId)
			from Note n
			where n.ownerId = :userId
			order by n.createdAt, n.id
			""")
	List<NoteTitle> titles(String userId);

	/** Folders without notes are missing here. */
	@Query("""
			select new app.scribe.notes.FolderCount(n.folderId, count(n))
			from Note n
			where n.ownerId = :userId
			group by n.folderId
			""")
	List<FolderCount> countPerFolder(String userId);

	long countByOwnerIdAndFolderId(String ownerId, UUID folderId);

	/** Gives the number of deleted notes: 1, or 0 if this user has no such note. */
	@Modifying
	@Query("delete from Note n where n.id = :id and n.ownerId = :userId")
	int delete(UUID id, String userId);

	@Modifying
	@Query("delete from Note n where n.folderId = :folderId and n.ownerId = :userId")
	void deleteAllIn(UUID folderId, String userId);

	@Modifying
	@Query("delete from Note n where n.ownerId = :userId")
	void deleteAllOf(String userId);
}
