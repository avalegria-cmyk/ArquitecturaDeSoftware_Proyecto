<?php
declare(strict_types=1);
namespace App\Infrastructure\Persistence;
use App\Application\Ports\UserRepository;
use App\Domain\Identity\{User, Role};
use PDO;
final readonly class PdoUserRepository implements UserRepository {
    public function __construct(private PDO $db) {}
    private function find(string $column, mixed $value): ?User {
        $stmt = $this->db->prepare("SELECT * FROM users WHERE {$column} = ?");
        $stmt->execute([$value]); $r = $stmt->fetch();
        return $r ? new User((int)$r['id'], $r['name'], $r['email'], $r['password_hash'], Role::from($r['role']), (bool)$r['active']) : null;
    }
    public function findByEmail(string $email): ?User { return $this->find('email', $email); }
    public function findById(int $id): ?User { return $this->find('id', $id); }
    public function staff(): array { return $this->db->query("SELECT id, name, role FROM users WHERE active = 1 AND role IN ('administrador','encargado') ORDER BY FIELD(role,'administrador','encargado'), name")->fetchAll(); }
    public function teachers(): array { return $this->db->query("SELECT id, name, email FROM users WHERE active = 1 AND role = 'docente' ORDER BY name")->fetchAll(); }
    public function allPublic(): array { return $this->db->query('SELECT id, name, email, role, active, (initial_password_hash IS NOT NULL) AS canResetPassword FROM users ORDER BY name')->fetchAll(); }
}
