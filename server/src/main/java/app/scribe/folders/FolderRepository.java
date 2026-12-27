package app.scribe.folders;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;

/** Every method asks for the user, so it can never reach somebody else's folders. */
public interface FolderRepository extends Repository<Folder, UUID> {

	Folder save(Folder folder);

	boolean existsByIdAndOwnerId(UUID id, String ownerId);

	List<Folder> findAllByOwnerId(String ownerId);

	@Modifying
	@Query("delete from Folder f where f.id = :id and f.ownerId = :userId")
	void delete(UUID id, String userId);

	/**
	 * Takes the folders out of each other. Needed before "deleteAllOf", because some
	 * databases refuse to delete a folder while another one is still inside it.
	 */
	@Modifying
	@Query("update Folder f set f.parentId = null where f.ownerId = :userId")
	void unlinkAllOf(String userId);

	@Modifying
	@Query("delete from Folder f where f.ownerId = :userId")
	void deleteAllOf(String userId);
}
