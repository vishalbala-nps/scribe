package app.scribe.account;

import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;

/**
 * Only what is needed. Spring writes the code for these methods. "id" is always the
 * ID from the token of the person who is asking.
 */
interface UserRepository extends Repository<User, String> {

	boolean existsById(String id);

	User save(User user);

	@Modifying
	@Query("delete from User u where u.id = :id")
	void delete(String id);
}
