package app.scribe.folders;

import java.util.UUID;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;

/** Every method asks for the user, so it can never reach somebody else's folders. */
public interface FolderRepository extends Repository<Folder, UUID> {

	boolean existsByIdAndOwnerId(UUID id, String ownerId);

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
