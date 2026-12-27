package app.scribe.account;

import jakarta.persistence.LockModeType;
import java.util.Optional;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;

/**
 * Only what is needed. Spring writes the code for these methods. "id" is always the
 * ID from the token of the person who is asking.
 */
public interface UserRepository extends Repository<User, String> {

	boolean existsById(String id);

	User save(User user);

	/**
	 * Lets only one request at a time continue for this person. Others that call this
	 * wait here until the transaction of the first one ends. Reading is still possible.
	 */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("select u from User u where u.id = :id")
	Optional<User> lock(String id);

	@Modifying
	@Query("delete from User u where u.id = :id")
	void delete(String id);
}
